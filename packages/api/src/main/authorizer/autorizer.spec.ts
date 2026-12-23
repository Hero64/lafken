import 'reflect-metadata';
import { readFile } from 'node:fs/promises';
import {
  enableBuildEnvVariable,
  getMetadataPrototypeByKey,
  getResourceMetadata,
  type LambdaMetadata,
} from '@lafken/common';
import { describe, expect, it, vi } from 'vitest';
import {
  ApiKeyAuthorizer,
  AuthorizerHandler,
  CognitoAuthorizer,
  CustomAuthorizer,
} from './authorizer';
import { ApiAuthorizerType, AuthorizerReflectKeys } from './authorizer.types';

vi.mock('node:fs/promises', () => ({ readFile: vi.fn() }));

describe('Authorizers', () => {
  enableBuildEnvVariable();

  describe('Cognito Authorizer', () => {
    it('should exist cognito authorizer metadata', () => {
      @CognitoAuthorizer()
      class Auth {}

      const resource = getResourceMetadata(Auth);

      expect(resource).toBeDefined();
      expect(resource.type).toBe(ApiAuthorizerType.cognito);
    });
  });

  describe('ApiKey Authorizer', () => {
    it('should exist api key authorizer metadata', () => {
      @ApiKeyAuthorizer()
      class Auth {}

      const resource = getResourceMetadata(Auth);

      expect(resource).toBeDefined();
      expect(resource.type).toBe(ApiAuthorizerType.apiKey);
    });
  });

  describe('Custom Authorizer', () => {
    @CustomAuthorizer()
    class Auth {
      @AuthorizerHandler()
      test(_e: any) {
        return {
          principalId: 'test@test.com',
          allow: true,
        };
      }
    }
    it('should exist custom authorizer metadata', () => {
      const resource = getResourceMetadata(Auth);

      expect(resource).toBeDefined();
      expect(resource.type).toBe(ApiAuthorizerType.custom);
    });

    it('should exist test handler', () => {
      const resource = getMetadataPrototypeByKey<LambdaMetadata>(
        Auth,
        AuthorizerReflectKeys.handler
      );

      expect(resource.name).toBe('test');
    });

    it('should get permissions in lambda execution', async () => {
      vi.mocked(readFile).mockImplementation(() =>
        Promise.resolve(`{
        "/test": {
          "GET": ["foo", "bar"]
        }
      }`)
      );

      const auth = new Auth();

      const response = await (auth.test as any)({
        httpMethod: 'GET',
        methodArn: 'test',
        requestContext: {
          resourcePath: '/test',
        },
      });

      expect(response).toStrictEqual({
        principalId: 'test@test.com',
        context: undefined,
        policyDocument: {
          Version: '2012-10-17',
          Statement: [
            {
              Action: 'execute-api:Invoke',
              Effect: 'Allow',
              Resource: 'test',
            },
          ],
        },
      });
    });

    const getPermissions = async (httpMethod: string) => {
      let permissions: string[] | undefined;
      class Handler {
        @AuthorizerHandler()
        test(e: any) {
          permissions = e.permissions;
          return { principalId: 'test', allow: true };
        }
      }

      await (new Handler().test as any)({
        httpMethod,
        methodArn: 'test',
        requestContext: { resourcePath: '/test' },
      });

      return permissions;
    };

    it('should use the ANY scopes unless the verb has its own entry', async () => {
      vi.mocked(readFile).mockResolvedValue(
        '{"/test": {"ANY": ["any"], "POST": ["post"]}}'
      );

      expect(await getPermissions('GET')).toStrictEqual(['any']);
      expect(await getPermissions('POST')).toStrictEqual(['post']);
    });

    it('should get no permissions without a permissions file', async () => {
      vi.mocked(readFile).mockRejectedValue(
        Object.assign(new Error('missing'), { code: 'ENOENT' })
      );

      expect(await getPermissions('GET')).toStrictEqual([]);
    });

    it('should not hide other errors reading the permissions file', async () => {
      vi.mocked(readFile).mockRejectedValue(
        Object.assign(new Error('denied'), { code: 'EACCES' })
      );
      await expect(getPermissions('GET')).rejects.toThrow('denied');

      vi.mocked(readFile).mockResolvedValue('{ corrupt');
      await expect(getPermissions('GET')).rejects.toThrow(SyntaxError);
    });
  });
});
