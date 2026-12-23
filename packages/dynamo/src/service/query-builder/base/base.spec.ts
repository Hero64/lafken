import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { NumberValueImpl as NumberValue } from '@aws-sdk/util-dynamodb';
import { describe, expect, it } from 'vitest';
import { DynamoIndexes } from '../dynamo-index/dynamo-index';
import { FindBuilder } from '../find/find';
import type { Filter } from '../query-builder.types';
import { ScanBuilder } from '../scan/scan';
import { UpdateBuilder } from '../update/update';
import { UpsertBuilder } from '../upsert/upsert';
import { QueryBuilderBase } from './base';
import type { QueryBuilderProps } from './base.types';

const getQueryBuilderProps = (): QueryBuilderProps<any> => {
  return {
    client: new DynamoDBClient(),
    fields: {},
    modelProps: {
      name: 'test',
      readCapacity: 0,
      writeCapacity: 0,
      indexes: [],
    },
    partitionKey: 'email',
    sortKey: 'name',
  };
};

describe('Query builder base', () => {
  describe('Condition Expression', () => {
    it('should return a valid condition expression', () => {
      class QueryBuilder extends QueryBuilderBase<any> {
        public getConditionExpression() {
          return this.getKeyConditionExpression({
            partition: {
              name: 'test',
            },
            sort: {
              age: 12,
            },
          });
        }
      }

      const qb = new QueryBuilder(getQueryBuilderProps());

      expect(qb.getConditionExpression()).toEqual('#name = :name and #age = :age');
    });

    it('should return a valid condition expression using a multi attribute index', () => {
      class QueryBuilder extends QueryBuilderBase<any> {
        public getConditionExpression() {
          return this.getKeyConditionExpression(
            {
              partition: {
                name: 'test',
                email: 'test@test.com',
              },
              sort: {
                age: 12,
                foo: 'bar',
                baz: {
                  beginsWith: 'test',
                },
              },
            },
            {
              name: 'multi_attribute_index',
              type: 'global',
              partitionKey: new Set(['name', 'email']),
              sortKey: new Set(['age', 'foo', 'baz']),
            }
          );
        }
      }

      const qb = new QueryBuilder(getQueryBuilderProps());

      expect(qb.getConditionExpression()).toEqual(
        '#name = :name and #email = :email and #age = :age and #foo = :foo and begins_with(#baz, :baz)'
      );
    });

    it('should omit undefined partition attributes and build expression with defined keys only', () => {
      class QueryBuilder extends QueryBuilderBase<any> {
        public getConditionExpression() {
          return this.getKeyConditionExpression(
            {
              partition: {
                name: 'test',
                email: undefined,
              },
              sort: {
                age: 12,
              },
            },
            {
              name: 'partial_partition_index',
              type: 'global',
              partitionKey: new Set(['name']),
              sortKey: new Set(['age']),
            }
          );
        }
      }

      const qb = new QueryBuilder(getQueryBuilderProps());

      expect(qb.getConditionExpression()).toEqual('#name = :name and #age = :age');
    });

    it('should omit undefined sort attributes and build expression with defined keys only', () => {
      class QueryBuilder extends QueryBuilderBase<any> {
        public getConditionExpression() {
          return this.getKeyConditionExpression(
            {
              partition: {
                name: 'test',
                email: 'test@test.com',
              },
              sort: {
                age: 12,
                foo: undefined,
              },
            },
            {
              name: 'partial_sort_index',
              type: 'global',
              partitionKey: new Set(['name', 'email']),
              sortKey: new Set(['age']),
            }
          );
        }
      }

      const qb = new QueryBuilder(getQueryBuilderProps());

      expect(qb.getConditionExpression()).toEqual(
        '#name = :name and #email = :email and #age = :age'
      );
    });

    it('should omit undefined attributes in both partition and sort keys', () => {
      class QueryBuilder extends QueryBuilderBase<any> {
        public getConditionExpression() {
          return this.getKeyConditionExpression(
            {
              partition: {
                name: 'test',
                email: undefined,
              },
              sort: {
                age: 12,
                foo: undefined,
              },
            },
            {
              name: 'partial_multi_index',
              type: 'global',
              partitionKey: new Set(['name']),
              sortKey: new Set(['age']),
            }
          );
        }
      }

      const qb = new QueryBuilder(getQueryBuilderProps());

      expect(qb.getConditionExpression()).toEqual('#name = :name and #age = :age');
    });

    it('should throw error to invalid multi attribute selection', () => {
      class QueryBuilder extends QueryBuilderBase<any> {
        public getConditionExpression() {
          return this.getKeyConditionExpression(
            {
              partition: {
                name: 'test',
                email: 'test@test.com',
              },
              sort: {
                age: 12,
                baz: '',
                foo: {
                  beginsWith: 'test',
                },
              },
            },
            {
              name: 'multi_attribute_index',
              type: 'global',
              partitionKey: new Set(['name', 'email']),
              sortKey: new Set(['age', 'foo', 'baz']),
            }
          );
        }
      }

      const qb = new QueryBuilder(getQueryBuilderProps());

      expect(qb.getConditionExpression).toThrow();
    });
  });

  describe('Filter Expression', () => {
    it('should return a valid filter expression', () => {
      class QueryBuilder extends QueryBuilderBase<any> {
        public getQueryFilter() {
          return this.getFilterExpression({
            name: 'foo',
            age: 10,
          });
        }
      }

      const qb = new QueryBuilder(getQueryBuilderProps());
      expect(qb.getQueryFilter()).toEqual('#name = :name_1_0 and #age = :age_1_1');
    });

    it('should return a valid filter expression in complex filter', () => {
      class QueryBuilder extends QueryBuilderBase<any> {
        public getQueryFilter() {
          return this.getFilterExpression({
            age: {
              between: [1, 100],
            },
            email: {
              contains: '@gmail.com',
            },
            OR: [
              {
                name: {
                  in: ['foo', 'bar', 'other'],
                },
              },
              {
                other: {
                  notExist: true,
                },
              },
            ],
          });
        }
      }

      const qb = new QueryBuilder(getQueryBuilderProps());

      expect(qb.getQueryFilter()).toEqual(
        '#age BETWEEN :age_1_0_0 and :age_1_0_1 and contains(#email, :email_1_1) and (#name in (:name_2_0_0,:name_2_0_1,:name_2_0_2) or attribute_not_exists(#other))'
      );
    });

    it('should omit attributes whose value is undefined', () => {
      class QueryBuilder extends QueryBuilderBase<any> {
        protected omitUndefinedFilters = true;

        public getQueryFilter() {
          return this.getFilterExpression({
            name: undefined,
            age: { notEqual: undefined },
            email: {
              contains: '@gmail.com',
            },
          });
        }
      }

      const qb = new QueryBuilder(getQueryBuilderProps());
      expect(qb.getQueryFilter()).toEqual('contains(#email, :email_1_1)');
    });

    it('should allow range operators on string attributes', () => {
      const filter: Filter<{ updatedAt: string; createdAt?: string }> = {
        updatedAt: { between: ['2026-01-01T00:00:00.000Z', '2026-01-02T00:00:00.000Z'] },
        createdAt: { greaterOrEqualThan: '2026-01-01T00:00:00.000Z' },
      };

      class QueryBuilder extends QueryBuilderBase<any> {
        public getQueryFilter() {
          return this.getFilterExpression(filter);
        }
      }

      const qb = new QueryBuilder(getQueryBuilderProps());
      expect(qb.getQueryFilter()).toEqual(
        '#updatedAt BETWEEN :updatedAt_1_0_0 and :updatedAt_1_0_1 and #createdAt >= :createdAt_1_1'
      );
    });

    it('should omit a nested filter group when all of its attributes are undefined', () => {
      class QueryBuilder extends QueryBuilderBase<any> {
        protected omitUndefinedFilters = true;

        public getQueryFilter() {
          return this.getFilterExpression({
            address: {
              city: undefined,
            },
            email: {
              contains: '@gmail.com',
            },
          });
        }
      }

      const qb = new QueryBuilder(getQueryBuilderProps());
      expect(qb.getQueryFilter()).toEqual('contains(#email, :email_1_1)');
      expect(qb.getQueryFilter()).not.toContain('#address');
    });

    it('should return an empty expression when all attributes are undefined', () => {
      class QueryBuilder extends QueryBuilderBase<any> {
        protected omitUndefinedFilters = true;

        public getQueryFilter() {
          return this.getFilterExpression({
            name: undefined,
            age: { notEqual: undefined },
          });
        }
      }

      const qb = new QueryBuilder(getQueryBuilderProps());
      expect(qb.getQueryFilter()).toEqual('');
    });
  });

  describe('Regressions', () => {
    class QueryBuilder extends QueryBuilderBase<any> {
      public getFilter(filter: Filter<any>) {
        return {
          expression: this.getFilterExpression(filter),
          values: this.attributeValues,
        };
      }

      public getSortCondition(sort: Record<string, any>) {
        return this.getKeyConditionExpression(
          { partition: { name: 'test' }, sort },
          {
            name: 'by_name',
            type: 'global',
            partitionKey: new Set(['name']),
            sortKey: new Set(['age']),
          }
        );
      }
    }

    it.each([
      {
        name: 'nested attributes',
        filter: { OR: [{ address: { city: 'A' } }, { address: { city: 'B' } }] },
        expected: ['A', 'B'],
      },
      {
        name: 'nested between',
        filter: {
          OR: [
            { address: { zip: { between: [1, 2] } } },
            { address: { zip: { between: [3, 4] } } },
          ],
        },
        expected: [1, 2, 3, 4],
      },
      {
        name: 'an AND followed by a sibling condition',
        filter: { OR: [{ AND: [{ age: 1 }, { age: 2 }] }, { age: 3 }] },
        expected: [1, 2, 3],
      },
    ])('should keep every OR value for $name', ({ filter, expected }) => {
      const { expression, values } = new QueryBuilder(getQueryBuilderProps()).getFilter(
        filter as Filter<any>
      );

      const placeholders = expression.match(/:\w+/g) ?? [];
      expect(placeholders.map((placeholder) => values[placeholder])).toEqual(expected);
    });

    it('should keep a falsy sort value on a global index', () => {
      const qb = new QueryBuilder(getQueryBuilderProps());

      expect(qb.getSortCondition({ age: 0 })).toBe('#name = :name and #age = :age');
    });
  });

  describe('Write conditions and read filters', () => {
    const key = { email: 'a@b.c', name: 'test' };

    const upsert = (condition: any) => {
      const command = new UpsertBuilder<any>({
        ...getQueryBuilderProps(),
        item: key,
        inputProps: { condition },
      }).getCommand();

      return {
        expression: command.ConditionExpression,
        names: command.ExpressionAttributeNames,
        values: command.ExpressionAttributeValues,
      };
    };

    const update = (condition: any) => {
      const command = new UpdateBuilder<any>({
        ...getQueryBuilderProps(),
        inputProps: { keyCondition: key, removeValues: { old: true }, condition },
      }).getCommand();

      return {
        expression: command.ConditionExpression,
        names: command.ExpressionAttributeNames,
        values: command.ExpressionAttributeValues,
      };
    };

    const scan = (filter: any) => {
      const command = new ScanBuilder<any>({
        ...getQueryBuilderProps(),
        inputProps: { filter },
      }).getCommand();

      return {
        expression: command.FilterExpression,
        names: command.ExpressionAttributeNames,
        values: command.ExpressionAttributeValues,
      };
    };

    const find = (filter: any) =>
      new FindBuilder<any>({
        ...getQueryBuilderProps(),
        indexes: new DynamoIndexes([], 'email', 'name'),
        inputProps: { keyCondition: { partition: { email: 'a@b.c' } }, filter },
      }).getCommand().FilterExpression;

    it.each([
      {
        name: 'null next to another attribute',
        filter: { n: 3, x: null },
        expression: '#n = :n_1_0 and #x = :x_1_1',
        values: { ':n_1_0': { N: '3' }, ':x_1_1': { NULL: true } },
      },
      {
        name: 'null alone',
        filter: { x: null },
        expression: '#x = :x_1_0',
        values: { ':x_1_0': { NULL: true } },
      },
      {
        name: 'null inside a nested object',
        filter: { address: { zip: null } },
        expression: '#address.#zip = :address_zip_1_0',
        values: { ':address_zip_1_0': { NULL: true } },
      },
      {
        name: 'an array',
        filter: { tags: ['a', 'b'] },
        expression: '#tags = :tags_1_0',
        values: { ':tags_1_0': { L: [{ S: 'a' }, { S: 'b' }] } },
      },
      {
        name: 'an empty array',
        filter: { tags: [] },
        expression: '#tags = :tags_1_0',
        values: { ':tags_1_0': { L: [] } },
      },
      {
        name: 'a Set',
        filter: { tags: new Set(['a']) },
        expression: '#tags = :tags_1_0',
        values: { ':tags_1_0': { SS: ['a'] } },
      },
      {
        name: 'a binary',
        filter: { data: new Uint8Array([1, 2]) },
        expression: '#data = :data_1_0',
        values: { ':data_1_0': { B: new Uint8Array([1, 2]) } },
      },
      {
        name: 'null, array and nested values mixed in OR and AND',
        filter: {
          OR: [{ x: null }, { AND: [{ tags: [] }, { address: { zip: null } }] }],
        },
        expression:
          '(#x = :x_2_0 or #tags = :tags_4_0 and #address.#zip = :address_zip_1_0)',
        values: {
          ':x_2_0': { NULL: true },
          ':tags_4_0': { L: [] },
          ':address_zip_1_0': { NULL: true },
        },
      },
      {
        name: 'nested attributes named like an operator',
        filter: { stock: { in: 5, out: 2 } },
        expression: '#stock.#in = :stock_in_1_0 and #stock.#out = :stock_out_1_1',
        values: { ':stock_in_1_0': { N: '5' }, ':stock_out_1_1': { N: '2' } },
      },
      {
        name: 'several operators on the same attribute',
        filter: { age: { greaterThan: 1, lessThan: 5 } },
        expression: '#age > :age_1_0 and #age < :age_1_1',
        values: { ':age_1_0': { N: '1' }, ':age_1_1': { N: '5' } },
      },
    ])('should keep $name', ({ filter, expression, values }) => {
      for (const result of [upsert(filter), scan(filter)]) {
        expect(result.expression).toBe(expression);
        expect(result.values).toEqual(values);

        const names = [...new Set(expression.match(/#\w+/g))].sort();
        expect(Object.keys(result.names ?? {}).sort()).toEqual(names);
      }

      expect(find(filter)).toBe(expression);
      expect(Object.values(update(filter).values ?? {})).toEqual(Object.values(values));
    });

    it('should walk into nested class instances', () => {
      class Address {
        constructor(
          public city: string,
          public zip: any
        ) {}
      }
      const filter = { n: 3, address: new Address('A', { greaterThan: 1 }) };
      const expected = {
        expression:
          '#n = :n_1_0 and #address.#city = :address_city_1_0 and #address.#zip > :address_zip_1_1',
        names: { '#n': 'n', '#address': 'address', '#city': 'city', '#zip': 'zip' },
        values: {
          ':n_1_0': { N: '3' },
          ':address_city_1_0': { S: 'A' },
          ':address_zip_1_1': { N: '1' },
        },
      };

      expect(scan(filter)).toEqual(expected);
      expect(upsert(filter)).toEqual(expected);
      expect(find(filter)).toBe(expected.expression);
      expect(update(filter).expression).toBe(
        '#n = :n_1_0 and #address.#city = :address_city_1_0 and #address.#zip > :address_zip_1_1'
      );
    });

    it.each([
      { name: 'a Map', value: new Map([['a', 1]]), expected: { M: { a: { N: '1' } } } },
      { name: 'a NumberValue', value: NumberValue.from('1.5'), expected: { N: '1.5' } },
      { name: 'a boxed number', value: Object(5), expected: { N: '5' } },
    ])('should compare $name by equality', ({ value, expected }) => {
      for (const run of [scan, upsert]) {
        expect(run({ x: value })).toEqual({
          expression: '#x = :x_1_0',
          names: { '#x': 'x' },
          values: { ':x_1_0': expected },
        });
      }
    });

    it('should reject a Date instead of ignoring it', () => {
      const filter = { n: 3, createdAt: new Date() };

      for (const run of [upsert, update, scan, find]) {
        expect(() => run(filter)).toThrow('Unsupported type passed');
      }
    });

    it.each([
      { filter: { n: 3, x: undefined }, attribute: 'x' },
      { filter: { n: { greaterThan: undefined } }, attribute: 'n' },
      { filter: { n: { greaterThan: 1, lessThan: undefined } }, attribute: 'n' },
      { filter: { n: { greaterThan: 1, notExist: undefined } }, attribute: 'n' },
      { filter: { n: { between: [1, undefined] } }, attribute: 'n' },
      { filter: { n: { in: [1, undefined] } }, attribute: 'n' },
      { filter: { tags: ['a', undefined] }, attribute: 'tags' },
      { filter: { n: 3, address: { city: undefined } }, attribute: 'address.city' },
      { filter: { stock: { in: undefined, out: 2 } }, attribute: 'stock.in' },
      { filter: { OR: [{ n: 3 }, { x: undefined }] }, attribute: 'x' },
      { filter: { OR: [{ AND: [{ n: 3 }, { x: undefined }] }] }, attribute: 'x' },
    ])('should reject the undefined write condition $filter', ({ filter, attribute }) => {
      const message = `Condition on "${attribute}" has an undefined value`;

      expect(() => upsert(filter)).toThrow(message);
      expect(() => update(filter)).toThrow(message);
    });

    it.each([{}, { n: 3, address: {} }, { n: 3, OR: [] }, { AND: [{ n: 3 }, {}] }])(
      'should reject the empty write condition %j',
      (filter) => {
        expect(() => upsert(filter)).toThrow('is empty');
        expect(() => update(filter)).toThrow('is empty');
      }
    );

    it.each([
      {},
      { x: undefined },
      { n: { greaterThan: undefined } },
      { address: { city: undefined } },
      { OR: [{ x: undefined }, { AND: [{ n: { in: undefined } }] }] },
    ])('should not send a read filter when nothing is left in %j', (filter) => {
      expect(scan(filter)).toEqual({
        expression: undefined,
        names: undefined,
        values: undefined,
      });
      expect(find(filter)).toBeUndefined();
    });

    it('should drop only the undefined operator of a read filter', () => {
      expect(scan({ age: { lessThan: 5, notExist: undefined } }).expression).toBe(
        '#age < :age_1_0'
      );
      expect(scan({ age: { greaterThan: undefined, lessThan: 5 } }).expression).toBe(
        '#age < :age_1_0'
      );
    });
  });

  describe('Attribute and Names', () => {
    it('should get attributes', () => {
      class QueryBuilder extends QueryBuilderBase<any> {
        public getAttributes() {
          this.getKeyConditionExpression({
            partition: {
              name: 'test',
            },
            sort: {
              age: 12,
            },
          });

          return this.getAttributesAndNames();
        }
      }

      const qb = new QueryBuilder(getQueryBuilderProps());

      expect(qb.getAttributes()).toStrictEqual({
        ExpressionAttributeNames: { '#name': 'name', '#age': 'age' },
        ExpressionAttributeValues: { ':name': { S: 'test' }, ':age': { N: '12' } },
      });
    });
  });
});
