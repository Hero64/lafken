import type { ApiGatewayIntegration } from '@cdktn/provider-aws/lib/api-gateway-integration';
import { ApiGatewayIntegrationResponse } from '@cdktn/provider-aws/lib/api-gateway-integration-response';
import type { ApiGatewayMethod } from '@cdktn/provider-aws/lib/api-gateway-method';
import { ApiGatewayMethodResponse } from '@cdktn/provider-aws/lib/api-gateway-method-response';
import type { TerraformResource } from 'cdktn';
import type { CorsOptions, RestApi } from '../../../resolver.types';
import { moveFromLegacyId } from '../../../utils/legacy-id.utils';
import { CorsHelper } from '../method/helpers/cors/cors';
import type { ResponseHandler } from '../method/helpers/response/response.types';
import type {
  ResponseObject,
  XAmazonIntegrationResponse,
} from '../openapi/openapi.types';

const METHOD_RESPONSE_HEADER_PREFIX = 'method.response.header.';
const HEADER_NAME_PATTERN = /^[!#$%&'*+\-.^_`|~0-9A-Za-z]+$/;

export class ResponseFactory {
  private responses: TerraformResource[] = [];
  private corsHelper = new CorsHelper();
  private staticHeaders: Record<string, string>;

  constructor(
    private scope: RestApi,
    responseHeaders: Record<string, string> = {}
  ) {
    this.staticHeaders = {};
    for (const [name, value] of Object.entries(responseHeaders)) {
      if (!HEADER_NAME_PATTERN.test(name)) {
        throw new Error(`responseHeaders: "${name}" is not a valid HTTP header name.`);
      }
      if (value.includes("'")) {
        throw new Error(
          `responseHeaders: the value of "${name}" cannot contain a single quote, API Gateway wraps static header values in single quotes.`
        );
      }
      this.staticHeaders[`${METHOD_RESPONSE_HEADER_PREFIX}${name}`] = `'${value}'`;
    }
  }

  get resources() {
    return this.responses;
  }

  /** The static `responseHeaders`, rekeyed for a gateway response's own prefix. */
  get gatewayResponseHeaders(): Record<string, string> {
    return Object.fromEntries(
      Object.entries(this.staticHeaders).map(([key, value]) => [
        key.replace(METHOD_RESPONSE_HEADER_PREFIX, 'gatewayresponse.header.'),
        value,
      ])
    );
  }

  /**
   * Openapi-mode counterpart of {@link createResponses}: builds the operation
   * `responses` map and the `x-amazon-apigateway-integration.responses` map
   * from the same {@link ResponseHandler} data, without creating any resource.
   */
  public buildResponseFragments(
    responses: ResponseHandler[],
    baseName: string,
    cors?: CorsOptions
  ) {
    const operationResponses: Record<string, ResponseObject> = {};
    const integrationResponses: Record<string, XAmazonIntegrationResponse> = {};

    for (const response of responses) {
      const responseName = `${baseName}-${response.statusCode}`;
      const { methodParameters, integrationParameters } = this.mergeHeaderParameters(
        response,
        cors
      );

      const headers = this.buildResponseHeaders(methodParameters);
      const content = this.buildResponseContent(response, responseName);

      operationResponses[response.statusCode] = {
        description: response.statusCode,
        headers,
        content,
      };

      const key = response.selectionPattern ?? 'default';
      integrationResponses[key] = {
        statusCode: response.statusCode,
        responseTemplates: response.template
          ? { 'application/json': response.template }
          : undefined,
        responseParameters:
          Object.keys(integrationParameters).length > 0
            ? integrationParameters
            : undefined,
      };
    }

    return { operationResponses, integrationResponses };
  }

  private mergeHeaderParameters(response: ResponseHandler, cors?: CorsOptions) {
    const headers = {
      ...this.staticHeaders,
      ...(this.corsHelper.isEnabled(cors)
        ? this.corsHelper.buildActualResponseHeaders(cors, response.statusCode)
        : {}),
    };

    return {
      methodParameters: {
        ...response.methodParameters,
        ...this.corsHelper.buildMethodResponseParameters(headers),
      },
      integrationParameters: { ...response.integrationParameters, ...headers },
    };
  }

  private buildResponseHeaders(methodParameters?: Record<string, boolean>) {
    if (!methodParameters) {
      return undefined;
    }

    const headers: Record<string, { schema: { type: 'string' } }> = {};
    for (const key of Object.keys(methodParameters)) {
      const name = key.replace(METHOD_RESPONSE_HEADER_PREFIX, '');
      headers[name] = { schema: { type: 'string' } };
    }

    return Object.keys(headers).length > 0 ? headers : undefined;
  }

  private buildResponseContent(response: ResponseHandler, responseName: string) {
    if (
      !response.field ||
      (response.field.type === 'Object' && response.field.properties === undefined)
    ) {
      return undefined;
    }

    const { ref } = this.scope.modelFactory.getModel({
      field: response.field,
      defaultModelName: `${responseName}Model`,
    });

    return {
      'application/json': { schema: { $ref: ref } },
    };
  }

  public createResponses(
    method: ApiGatewayMethod,
    integration: ApiGatewayIntegration,
    responses: ResponseHandler[],
    baseName: string,
    cors?: CorsOptions
  ) {
    for (const response of responses) {
      const responseName = `${baseName}-${response.statusCode}`;
      const { methodParameters, integrationParameters } = this.mergeHeaderParameters(
        response,
        cors
      );

      const methodResponse = new ApiGatewayMethodResponse(
        this.scope,
        `${method.node.id}-${response.statusCode}-response`,
        {
          httpMethod: method.httpMethod,
          resourceId: method.resourceId,
          restApiId: this.scope.id,
          statusCode: response.statusCode,
          responseParameters:
            Object.keys(methodParameters).length > 0 ? methodParameters : undefined,
          dependsOn: [method, integration],
          responseModels:
            response.field &&
            (response.field.type !== 'Object' || response.field.properties !== undefined)
              ? {
                  'application/json': this.scope.modelFactory.getModel({
                    field: response.field,
                    defaultModelName: `${responseName}Model`,
                    dependsOn: [method, integration],
                  }).name,
                }
              : undefined,
        }
      );

      const integrationResponse = new ApiGatewayIntegrationResponse(
        this.scope,
        `${integration.node.id}-${response.statusCode}-response`,
        {
          httpMethod: integration.httpMethod,
          resourceId: integration.resourceId,
          restApiId: this.scope.id,
          statusCode: response.statusCode,
          responseParameters:
            Object.keys(integrationParameters).length > 0
              ? integrationParameters
              : undefined,
          selectionPattern: response.selectionPattern,
          responseTemplates: response.template
            ? { 'application/json': response.template }
            : undefined,
          dependsOn: [integration, methodResponse],
        }
      );
      moveFromLegacyId(methodResponse, `${responseName}-method-response`);
      moveFromLegacyId(integrationResponse, `${responseName}-integration-response`);

      this.responses.push(methodResponse, integrationResponse);
    }
  }
}
