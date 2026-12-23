import { existsSync } from 'node:fs';
import { mkdir, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { LambdaFunction } from '@cdktn/provider-aws/lib/lambda-function';
import { describe, expect, it, vi } from 'vitest';
import { createSha256, setupTestingStack } from '../../../utils';
import { lambdaAssets } from './asset';

vi.mock('cdktn', async (importOriginal) => {
  const actual = await importOriginal<typeof import('cdktn')>();

  return {
    ...actual,
    TerraformAsset: vi.fn().mockImplementation(function (this: any) {
      this.id = 'testing';
    }),
  };
});

vi.mock('rolldown', () => ({ build: vi.fn() }));

describe('Lambda Assets', () => {
  it('should initialize asset metadata', () => {
    lambdaAssets.initializeMetadata({
      asset: {
        foldername: '/tmp',
        filename: 'handler',
        bundler: { minify: false },
      },
      resource: {
        className: 'Testing',
        methods: [{ name: 'foo' }, { name: 'bar' }],
      },
    });

    const prebuildPath = '/tmp/handler.js';
    const internalState = (lambdaAssets as any).lambdaAssets;

    expect(internalState[prebuildPath]).toEqual({
      lambdas: [],
      metadata: {
        filename: 'handler',
        foldername: '/tmp',
        bundler: { minify: false },
      },
      resources: {
        Testing: {
          className: 'Testing',
          methods: [{ name: 'foo' }, { name: 'bar' }],
        },
      },
    });
  });

  it('should create terraform asset', async () => {
    const { stack } = setupTestingStack();
    lambdaAssets.initializeMetadata({
      asset: {
        foldername: '/tmp',
        filename: 'handler',
        bundler: { minify: false },
      },
      resource: {
        className: 'Testing',
        methods: [{ name: 'foo' }, { name: 'bar' }],
      },
    });

    const lambda = new LambdaFunction(stack, 'test-handler', {
      functionName: 'index.test',
      role: '',
    });

    lambdaAssets.addLambda({
      filename: 'handler',
      foldername: '/tmp',
      scope: stack,
      lambda,
    });
    const mock = vi.spyOn(lambdaAssets as any, 'buildAsset').mockResolvedValue({
      path: 'index.js',
    });

    await lambdaAssets.createAssets();

    expect(mock).toHaveBeenCalledTimes(1);
    mock.mockRestore();
  });

  it('should keep what every class of a file registers', async () => {
    const { stack } = setupTestingStack();
    const first = vi.fn();
    const second = vi.fn();

    for (const [className, afterBuild] of [
      ['Api', undefined],
      ['FirstAuth', first],
      ['SecondAuth', second],
    ] as const) {
      lambdaAssets.initializeMetadata({
        asset: {
          foldername: '/tmp',
          filename: 'shared',
          bundler: { externalPackages: [className] },
          afterBuild,
        },
        resource: { className, methods: [] },
      });
    }

    const outputPath = join(process.cwd(), '.out', createSha256('/tmp/shared.js'));
    const stale = join(outputPath, 'permissions.json');
    await mkdir(outputPath, { recursive: true });
    await writeFile(stale, '{}');

    const { metadata } = (lambdaAssets as any).lambdaAssets['/tmp/shared.js'];
    await (lambdaAssets as any).buildAsset({ scope: stack, metadata });

    const hasStaleFile = existsSync(stale);
    await rm(outputPath, { recursive: true, force: true });

    expect(first).toHaveBeenCalledWith(outputPath);
    expect(second).toHaveBeenCalledWith(outputPath);
    expect(metadata.bundler.externalPackages).toStrictEqual([
      'Api',
      'FirstAuth',
      'SecondAuth',
    ]);
    expect(hasStaleFile).toBe(false);
  });
});
