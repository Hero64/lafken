import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ApiGatewayApiKey } from '@cdktn/provider-aws/lib/api-gateway-api-key';
import { ApiGatewayAuthorizer } from '@cdktn/provider-aws/lib/api-gateway-authorizer';
import { ApiGatewayUsagePlan } from '@cdktn/provider-aws/lib/api-gateway-usage-plan';
import { ApiGatewayUsagePlanKey } from '@cdktn/provider-aws/lib/api-gateway-usage-plan-key';
import { CognitoUserPool } from '@cdktn/provider-aws/lib/cognito-user-pool';
import { enableBuildEnvVariable } from '@lafken/common';
import { initLambdaAssetMetadata, lafkenResource } from '@lafken/resolver';
import { Testing } from 'cdktn';
import { describe, expect, it, vi } from 'vitest';
import {
  ApiKeyAuthorizer,
  AuthorizerHandler,
  CognitoAuthorizer,
  CustomAuthorizer,
  Method,
} from '../../../../main';
import { setupInternalTestingRestApi } from '../../../utils/testing.utils';

vi.mock('@lafken/resolver', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@lafken/resolver')>();
  return {
    ...actual,
    initLambdaAssetMetadata: vi.fn(),
    LambdaHandler: vi.fn().mockImplementation(function (this: any) {
      this.arn = 'test-function';
      this.invokeArn = 'invokeArn';
    }),
  };
});

describe('authorizer factory', () => {
  enableBuildEnvVariable();

  it('should get a none authorizer properties', () => {
    const { restApi } = setupInternalTestingRestApi();
    const properties = restApi.authorizerFactory.getAuthorizerProps({
      fullPath: '/',
      method: Method.GET,
    });

    expect(properties).toStrictEqual({
      authorization: 'NONE',
    });
  });

  it('should create an api key authorizer', () => {
    @ApiKeyAuthorizer({
      name: 'api-key-auth',
      defaultKeys: ['test-key'],
    })
    class ApiKeyAuthTest {}

    const { restApi, stack } = setupInternalTestingRestApi({
      auth: {
        authorizers: [ApiKeyAuthTest],
        defaultAuthorizerName: 'api-key-auth',
      },
    });

    const properties = restApi.authorizerFactory.getAuthorizerProps({
      fullPath: '/',
      method: Method.GET,
      authorizer: {
        authorizerName: 'api-key-auth',
      },
    });

    const synthesized = Testing.synth(stack);

    expect(properties).toStrictEqual({ authorization: 'NONE', apiKeyRequired: true });

    expect(synthesized).toHaveResourceWithProperties(ApiGatewayUsagePlan, {
      name: 'api-key-auth',
    });
    expect(synthesized).toHaveResourceWithProperties(ApiGatewayApiKey, {
      name: 'test-key',
    });
    expect(synthesized).toHaveResourceWithProperties(ApiGatewayUsagePlanKey, {
      key_type: 'API_KEY',
    });
  });

  it('should create a custom authorizer', () => {
    @CustomAuthorizer({
      name: 'custom-auth',
    })
    class CustomAuthTest {
      @AuthorizerHandler()
      handler() {}
    }

    const { restApi, stack } = setupInternalTestingRestApi({
      auth: {
        authorizers: [CustomAuthTest],
        defaultAuthorizerName: 'custom-auth',
      },
    });

    const properties = restApi.authorizerFactory.getAuthorizerProps({
      fullPath: '/',
      method: Method.GET,
      authorizer: {
        authorizerName: 'custom-auth',
      },
    });

    const synthesized = Testing.synth(stack);

    expect(properties).toMatchObject({
      authorization: 'CUSTOM',
    });

    expect(synthesized).toHaveResourceWithProperties(ApiGatewayAuthorizer, {
      authorizer_uri: 'invokeArn',
      type: 'REQUEST',
      name: 'custom-auth',
    });
  });

  it('should create a cognito authorizer', () => {
    @CognitoAuthorizer({
      name: 'cognito-auth',
      userPoolArn: 'testing-user-pool',
    })
    class CognitoAuthTest {}

    const { restApi, stack } = setupInternalTestingRestApi({
      auth: {
        authorizers: [CognitoAuthTest],
        defaultAuthorizerName: 'cognito-auth',
      },
    });

    const UserPool = lafkenResource.make(CognitoUserPool);

    const userPool = new UserPool(stack, 'testing-user-pool', {
      name: 'testing-user-pool',
    });

    userPool.register('user-pool', 'testing-user-pool');

    const properties = restApi.authorizerFactory.getAuthorizerProps({
      fullPath: '/',
      method: Method.GET,
      authorizer: {
        authorizerName: 'cognito-auth',
      },
    });

    const synthesized = Testing.synth(stack);

    expect(properties).toMatchObject({
      authorization: 'COGNITO_USER_POOLS',
      authorizationScopes: undefined,
    });

    expect(synthesized).toHaveResourceWithProperties(ApiGatewayAuthorizer, {
      type: 'COGNITO_USER_POOLS',
    });
  });

  it('should get authorizers permissions', () => {
    @CustomAuthorizer({
      name: 'authorizer-permission',
    })
    class CustomAuthTest {
      @AuthorizerHandler()
      handler() {}
    }

    const { restApi } = setupInternalTestingRestApi({
      auth: {
        authorizers: [CustomAuthTest],
        defaultAuthorizerName: 'authorizer-permission',
      },
    });

    restApi.authorizerFactory.getAuthorizerProps({
      fullPath: '/',
      method: Method.GET,
      authorizer: {
        authorizerName: 'authorizer-permission',
        scopes: ['foo', 'bar'],
      },
    });

    expect(restApi.authorizerFactory.permissions).toContainEqual({
      filename: 'authorizer.spec.ts',
      foldername: __dirname,
      pathScopes: { '/': { GET: ['foo', 'bar'] } },
    });
  });

  it('should merge the scopes of authorizers sharing an output folder', async () => {
    @CustomAuthorizer({ name: 'first-auth' })
    class FirstAuth {
      @AuthorizerHandler()
      handler() {}
    }

    @CustomAuthorizer({ name: 'second-auth' })
    class SecondAuth {
      @AuthorizerHandler()
      handler() {}
    }

    const { restApi } = setupInternalTestingRestApi({
      auth: { authorizers: [FirstAuth, SecondAuth] },
    });
    vi.mocked(initLambdaAssetMetadata).mockClear();

    for (const [authorizerName, method] of [
      ['first-auth', Method.GET],
      ['second-auth', Method.POST],
    ] as const) {
      restApi.authorizerFactory.getAuthorizerProps({
        fullPath: '/users',
        method,
        authorizer: { authorizerName, scopes: [authorizerName] },
      });
    }

    const outputPath = await mkdtemp(join(tmpdir(), 'lafken-auth-'));
    const callbacks = vi
      .mocked(initLambdaAssetMetadata)
      .mock.calls.map(([props]) => props.afterBuild);

    // the last one runs twice: registering a class again must be harmless
    for (const afterBuild of [...callbacks, callbacks[1]]) {
      await afterBuild?.(outputPath);
    }

    const content = await readFile(join(outputPath, 'permissions.json'), 'utf-8');
    await rm(outputPath, { recursive: true });

    expect(JSON.parse(content)).toStrictEqual({
      '/users': { GET: ['first-auth'], POST: ['second-auth'] },
    });
  });
});
