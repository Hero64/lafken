import type { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { marshall } from '@aws-sdk/util-dynamodb';
import type { ClassResource } from '@lafken/common';
import type { LocalIndex } from '../../../main';
import type { GlobalIndexProperty } from '../dynamo-index/dynamo-index.types';
import type { AndFilter, Filter, KeyCondition, OrFilter } from '../query-builder.types';
import type {
  FilterResolverTypes,
  QueryBuilderProps,
  ResolveFilterProps,
} from './base.types';
import { filterKeys, filterResolver, notValueKeys } from './base.utils';

export class QueryBuilderBase<E extends ClassResource> {
  constructor(private options: QueryBuilderProps<E>) {}

  protected attributeNames: Record<string, string> = {};
  protected attributeValues: Record<string, any> = {};
  protected expressionGroupCounter = 0;

  /**
   * Returns the DynamoDB client used to execute this query.
   *
   * It is the client injected into the repository that created the builder, and it allows
   * operations grouping several builders, like the transactions, to send their command through
   * the same connection the builders would have used on their own.
   */
  public getClient(): DynamoDBClient {
    return this.options.client;
  }

  protected getKeyConditionExpression(
    expression: KeyCondition<E>,
    index?: LocalIndex<E> | GlobalIndexProperty
  ) {
    const { partition, sort } = expression;

    const isGlobalIndex = index?.type === 'global';

    this.validateGlobalKey(Object.keys(partition), isGlobalIndex);
    sort && this.validateGlobalKey(Object.keys(sort), isGlobalIndex);

    const partitionFilters: string[] = [];

    for (const key in partition) {
      if (partition[key] === undefined) {
        continue;
      }

      partitionFilters.push(
        this.resolveFilter({
          expressionName: key,
          value: partition[key],
          filterExpressionKey: 'equal',
        })
      );
    }

    if (!sort) {
      return partitionFilters.join(' and ');
    }

    let sortValues = sort;
    if (isGlobalIndex) {
      let sortCount = Object.keys(sort).length;
      sortValues = {};
      let lastOmittedAttribute: string | undefined;
      for (const attribute of index.sortKey) {
        const attributeName = attribute as keyof typeof sort;
        if (sort[attributeName] !== undefined && sort[attributeName] !== null) {
          if (lastOmittedAttribute) {
            throw new Error(
              `Index "${index.name}": sortKey attributes must be provided from left to right without skipping. Add "${lastOmittedAttribute}" before the later attributes.`
            );
          }

          if (sortCount > 1 && typeof sort[attributeName] === 'object') {
            throw new Error(
              `Index "${index.name}": only the last sortKey attribute can use a condition other than equality.`
            );
          }
          sortValues[attributeName] = sort[attributeName];
          sortCount--;
          continue;
        }

        lastOmittedAttribute = attribute;
      }
    }

    for (const key in sortValues) {
      if (sortValues[key] === undefined) {
        continue;
      }

      let filterExpressionKey: FilterResolverTypes = 'equal';

      let sortValue = sort[key];
      if (typeof sortValue === 'object') {
        filterExpressionKey = Object.keys(sortValue || {})[0] as FilterResolverTypes;
        sortValue = (sortValue as any)[filterExpressionKey];
      }

      partitionFilters.push(
        this.resolveFilter({
          expressionName: key,
          value: sortValue,
          filterExpressionKey,
        })
      );
    }

    return partitionFilters.join(' and ');
  }

  protected getFilterExpression<T>(
    filter: Filter<T> | OrFilter<T> | AndFilter<T>,
    names: string[] = [],
    union: 'or' | 'and' = 'and',
    counter = 0
  ) {
    counter += 1;
    const filterExpression: string[] = [];
    let index = 0;
    for (const key in filter) {
      switch (key) {
        case 'OR': {
          const orFilter = filter as OrFilter<T>;
          const orExpressions: string[] = [];
          for (const condition of orFilter.OR) {
            const expression = this.getFilterExpression(condition, names, 'and', counter);
            counter += 1;
            if (expression) {
              orExpressions.push(expression);
            }
          }

          if (orExpressions.length > 0) {
            const joined = orExpressions.join(' or ');
            filterExpression.push(orExpressions.length > 1 ? `(${joined})` : joined);
          }
          break;
        }
        case 'AND': {
          const andFilter = filter as AndFilter<T>;
          const andExpressions: string[] = [];
          for (const condition of andFilter.AND) {
            const expression = this.getFilterExpression(condition, names, 'and', counter);
            counter += 1;
            if (expression) {
              andExpressions.push(expression);
            }
          }

          if (andExpressions.length > 0) {
            filterExpression.push(andExpressions.join(' and '));
          }
          break;
        }
        default: {
          const keyFilter = (filter as unknown as Filter<T>)[key as keyof T] as Filter<T>;
          if (keyFilter === undefined) {
            continue;
          }
          const currentKeyNames = [...names, key];
          const keyName = currentKeyNames.join('.#');
          const keyValue = this.getUniqueValueName(
            `${currentKeyNames.join('_')}_${counter}`,
            index
          );

          if (typeof keyFilter === 'object') {
            const keys = Object.keys(keyFilter || {});
            const filterResolver = keys.find((key) => filterKeys.has(key));

            if (filterResolver) {
              const filterValue = keyFilter[filterResolver as keyof Filter<T>];
              if (
                filterValue === undefined &&
                !notValueKeys.has(filterResolver as FilterResolverTypes)
              ) {
                break;
              }

              const expression = this.resolveFilter({
                expressionName: keyName,
                keyName: key,
                filterExpressionKey: filterResolver as FilterResolverTypes,
                expressionValue: keyValue,
                value: filterValue,
              });

              filterExpression.push(expression);
              break;
            }
            const expression = this.getFilterExpression(
              keyFilter,
              currentKeyNames,
              union
            );
            if (expression) {
              this.attributeNames[`#${key}`] = key;
              filterExpression.push(expression);
            }
            break;
          }
          const expression = this.resolveFilter({
            expressionName: keyName,
            keyName: key,
            filterExpressionKey: 'equal',
            expressionValue: keyValue,
            value: keyFilter,
          });
          filterExpression.push(expression);
        }
      }
      index++;
    }

    return filterExpression.join(` ${union} `);
  }

  /**
   * Sibling conditions can reach the same attribute path with the same counter, so the index is
   * bumped until the placeholder is free. `_0` is checked too because `between` and `in` append
   * their own position to the name.
   */
  private getUniqueValueName(prefix: string, index: number) {
    let name = `${prefix}_${index}`;
    while (`:${name}` in this.attributeValues || `:${name}_0` in this.attributeValues) {
      index += 1;
      name = `${prefix}_${index}`;
    }

    return name;
  }

  protected getProjectionExpression(projection?: (string | number | symbol)[] | 'ALL') {
    if (!projection || projection === 'ALL') {
      return undefined;
    }

    return projection
      .map((attribute) => {
        const name = String(attribute);
        this.attributeNames[`#${name}`] = name;
        return `#${name}`;
      })
      .join(', ');
  }

  protected getAttributesAndNames() {
    return {
      ExpressionAttributeNames:
        Object.keys(this.attributeNames).length > 0 ? this.attributeNames : undefined,
      ExpressionAttributeValues:
        Object.keys(this.attributeValues).length > 0
          ? marshall(this.attributeValues, { removeUndefinedValues: true })
          : undefined,
    };
  }

  private resolveFilter = ({
    expressionName,
    filterExpressionKey,
    expressionValue,
    value,
    keyName = expressionName,
  }: ResolveFilterProps) => {
    const name = `#${expressionName}`;

    const { attributeValues, expression } = filterResolver[filterExpressionKey](
      name,
      expressionValue || expressionName,
      value
    );

    this.attributeNames[`#${keyName}`] = keyName;
    this.attributeValues = {
      ...this.attributeValues,
      ...attributeValues,
    };

    return expression;
  };

  private validateGlobalKey(keys: string[], isGlobalIndex: boolean) {
    if (keys.length > 1 && !isGlobalIndex) {
      throw new Error(
        'Composite partition keys are only supported on global secondary indexes with multi-attribute keys.'
      );
    }
  }
}
