import { CloudwatchEventBus } from '@cdktn/provider-aws/lib/cloudwatch-event-bus';
import { CloudwatchEventRule } from '@cdktn/provider-aws/lib/cloudwatch-event-rule';
import { CloudwatchEventTarget } from '@cdktn/provider-aws/lib/cloudwatch-event-target';
import { enableBuildEnvVariable } from '@lafken/common';
import {
  type AppModule,
  type AppStack,
  LambdaHandler,
  setupTestingStackWithModule,
} from '@lafken/resolver';
import { Testing } from 'cdktn';
import { describe, expect, it, vi } from 'vitest';
import { EventRule, Rule } from '../main';
import { EventRuleResolver } from './resolver';

vi.mock('@lafken/resolver', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@lafken/resolver')>();

  return {
    ...actual,
    LambdaHandler: vi.fn().mockImplementation(function (this: any) {
      this.arn = 'test-function';
    }),
  };
});

describe('event resolver', () => {
  enableBuildEnvVariable();

  describe('beforeCreate', () => {
    it('should create a default event bus without errors', async () => {
      const { stack } = setupTestingStackWithModule();
      const resolver = new EventRuleResolver();

      await expect(
        resolver.beforeCreate(stack as unknown as AppStack)
      ).resolves.not.toThrow();
    });

    it('should create a custom event bus', async () => {
      const { stack } = setupTestingStackWithModule();
      const resolver = new EventRuleResolver({
        busName: 'custom-bus',
      });

      await resolver.beforeCreate(stack as unknown as AppStack);

      const synthesized = Testing.synth(stack);
      expect(synthesized).toHaveResourceWithProperties(CloudwatchEventBus, {
        name: 'custom-bus',
      });
    });

    it('should create multiple custom event buses', async () => {
      const { stack } = setupTestingStackWithModule();
      const resolver = new EventRuleResolver({ busName: 'bus-a' }, { busName: 'bus-b' });

      await resolver.beforeCreate(stack as unknown as AppStack);

      const synthesized = Testing.synth(stack);
      expect(synthesized).toHaveResourceWithProperties(CloudwatchEventBus, {
        name: 'bus-a',
      });
      expect(synthesized).toHaveResourceWithProperties(CloudwatchEventBus, {
        name: 'bus-b',
      });
    });

    it('should throw error when bus name is default', async () => {
      const { stack } = setupTestingStackWithModule();
      const resolver = new EventRuleResolver({
        busName: 'default',
      });

      await expect(resolver.beforeCreate(stack as unknown as AppStack)).rejects.toThrow(
        'The "default" event bus already exists'
      );
    });
  });

  describe('create', () => {
    it('should create an event rule on the default bus', async () => {
      @EventRule()
      class TestEvent {
        @Rule({
          pattern: {
            source: 'my.service',
          },
        })
        onEvent() {}
      }

      const { stack, module } = setupTestingStackWithModule();
      const resolver = new EventRuleResolver();

      await resolver.beforeCreate(stack as unknown as AppStack);
      await resolver.create(module as unknown as AppModule, TestEvent);

      const synthesized = Testing.synth(stack);
      expect(synthesized).toHaveResourceWithProperties(CloudwatchEventRule, {
        name: 'onEvent-TestEvent',
      });
      expect(synthesized).toHaveResourceWithProperties(CloudwatchEventTarget, {
        arn: 'test-function',
        input_path: '$.detail',
      });
    });

    it('should create an event rule on a custom bus', async () => {
      @EventRule()
      class TestEvent {
        @Rule({
          bus: 'orders-bus',
          pattern: {
            source: 'orders.service',
          },
        })
        onOrder() {}
      }

      const { stack, module } = setupTestingStackWithModule();
      const resolver = new EventRuleResolver({
        busName: 'orders-bus',
      });

      await resolver.beforeCreate(stack as unknown as AppStack);
      await resolver.create(module as unknown as AppModule, TestEvent);

      const synthesized = Testing.synth(stack);
      expect(synthesized).toHaveResourceWithProperties(CloudwatchEventRule, {
        name: 'onOrder-TestEvent',
        event_bus_name: '${aws_cloudwatch_event_bus.orders-bus-bus.name}',
      });
    });

    it('should create multiple event rules from one resource', async () => {
      @EventRule()
      class TestEvent {
        @Rule({
          pattern: {
            source: 'service.a',
          },
        })
        ruleA() {}

        @Rule({
          pattern: {
            source: 'service.b',
          },
        })
        ruleB() {}
      }

      const { stack, module } = setupTestingStackWithModule();
      const resolver = new EventRuleResolver();

      await resolver.beforeCreate(stack as unknown as AppStack);
      await resolver.create(module as unknown as AppModule, TestEvent);

      const synthesized = Testing.synth(stack);
      expect(synthesized).toHaveResourceWithProperties(CloudwatchEventRule, {
        name: 'ruleA-TestEvent',
      });
      expect(synthesized).toHaveResourceWithProperties(CloudwatchEventRule, {
        name: 'ruleB-TestEvent',
      });
    });

    it('should create an event rule with detail type', async () => {
      @EventRule()
      class TestEvent {
        @Rule({
          pattern: {
            source: 'my.service',
            detailType: ['OrderCreated', 'OrderUpdated'],
          },
        })
        onOrder() {}
      }

      const { stack, module } = setupTestingStackWithModule();
      const resolver = new EventRuleResolver();

      await resolver.beforeCreate(stack as unknown as AppStack);
      await resolver.create(module as unknown as AppModule, TestEvent);

      const synthesized = Testing.synth(stack);
      expect(synthesized).toHaveResourceWithProperties(CloudwatchEventRule, {
        name: 'onOrder-TestEvent',
        event_pattern:
          '${jsonencode({"source" = ["my.service"], "detail-type" = ["OrderCreated", "OrderUpdated"]})}',
      });
    });

    it('should create an event rule with a $or pattern', async () => {
      @EventRule()
      class TestEvent {
        @Rule({
          pattern: {
            source: 'my.service',
            detail: {
              $or: [{ status: ['active'] }, { level: [{ numeric: ['>', 5] }] }],
            },
          },
        })
        onEvent() {}
      }

      const { stack, module } = setupTestingStackWithModule();
      const resolver = new EventRuleResolver();

      await resolver.beforeCreate(stack as unknown as AppStack);
      await resolver.create(module as unknown as AppModule, TestEvent);

      const synthesized = Testing.synth(stack);
      expect(synthesized).toHaveResourceWithProperties(CloudwatchEventRule, {
        name: 'onEvent-TestEvent',
        event_pattern:
          '${jsonencode({"source" = ["my.service"], "detail" = {"$or" = [{"status" = ["active"]}, {"level" = [{"numeric" = [">", 5]}]}]}})}',
      });
    });

    it('should create an event rule with retry policy', async () => {
      @EventRule()
      class TestEvent {
        @Rule({
          retryAttempts: 3,
          maxEventAge: 3600,
          pattern: {
            source: 'my.service',
          },
        })
        onEvent() {}
      }

      const { stack, module } = setupTestingStackWithModule();
      const resolver = new EventRuleResolver();

      await resolver.beforeCreate(stack as unknown as AppStack);
      await resolver.create(module as unknown as AppModule, TestEvent);

      const synthesized = Testing.synth(stack);
      expect(synthesized).toHaveResourceWithProperties(CloudwatchEventTarget, {
        arn: 'test-function',
        input_path: '$.detail',
        retry_policy: {
          maximum_retry_attempts: 3,
          maximum_event_age_in_seconds: 3600,
        },
      });
    });

    it('should create an event rule with s3 integration', async () => {
      @EventRule()
      class TestEvent {
        @Rule({
          integration: 's3',
          pattern: {
            detailType: ['Object Created'],
            detail: {
              bucket: {
                name: ['my-bucket'],
              },
            },
          },
        })
        onS3Event() {}
      }

      const { stack, module } = setupTestingStackWithModule();
      const resolver = new EventRuleResolver();

      await resolver.beforeCreate(stack as unknown as AppStack);
      await resolver.create(module as unknown as AppModule, TestEvent);

      const synthesized = Testing.synth(stack);
      expect(synthesized).toHaveResourceWithProperties(CloudwatchEventRule, {
        name: 'onS3Event-TestEvent',
        event_pattern:
          '${jsonencode({"source" = ["aws.s3"], "detail-type" = ["Object Created"], "detail" = {"bucket" = {"name" = ["my-bucket"]}}})}',
      });
    });

    it('should create an event rule with dynamodb integration', async () => {
      @EventRule()
      class TestEvent {
        @Rule({
          integration: 'dynamodb',
          pattern: {
            source: 'Users',
            detail: {
              eventName: ['INSERT'],
            },
          },
        })
        onDynamoEvent() {}
      }

      const { stack, module } = setupTestingStackWithModule();
      const resolver = new EventRuleResolver();

      await resolver.beforeCreate(stack as unknown as AppStack);
      await resolver.create(module as unknown as AppModule, TestEvent);

      const synthesized = Testing.synth(stack);
      expect(synthesized).toHaveResourceWithProperties(CloudwatchEventRule, {
        name: 'onDynamoEvent-TestEvent',
        event_pattern:
          '${jsonencode({"source" = ["dynamodb.Users"], "detail-type" = ["db:stream"], "detail" = {"eventName" = ["INSERT"], "dynamodb" = {}}})}',
      });
    });

    it('should transform dynamodb attribute filters', async () => {
      @EventRule()
      class TestEvent {
        @Rule({
          integration: 'dynamodb',
          pattern: {
            source: 'Users',
            detail: {
              keys: { id: 'abc' },
              newImage: { count: 5, active: true },
              oldImage: { name: { prefix: 'a' }, score: { numeric: ['>', 0] } },
            },
          },
        })
        onDynamoEvent() {}
      }

      const { stack, module } = setupTestingStackWithModule();
      const resolver = new EventRuleResolver();

      await resolver.beforeCreate(stack as unknown as AppStack);
      await resolver.create(module as unknown as AppModule, TestEvent);

      const synthesized = Testing.synth(stack);
      expect(synthesized).toHaveResourceWithProperties(CloudwatchEventRule, {
        name: 'onDynamoEvent-TestEvent',
        event_pattern:
          '${jsonencode({"source" = ["dynamodb.Users"], "detail-type" = ["db:stream"], "detail" = {"dynamodb" = {"Keys" = {"id" = {"S" = ["abc"]}}, "NewImage" = {"count" = {"N" = [5]}, "active" = {"BOOL" = [true]}}, "OldImage" = {"name" = {"S" = [{"prefix" = "a"}]}, "score" = {"N" = [{"numeric" = [">", 0]}]}}}}})}',
      });
    });

    it('should call LambdaHandler with correct config', async () => {
      @EventRule()
      class TestEvent {
        @Rule({
          pattern: {
            source: 'test.source',
          },
        })
        handler() {}
      }

      const { stack, module } = setupTestingStackWithModule();
      const resolver = new EventRuleResolver();

      await resolver.beforeCreate(stack as unknown as AppStack);
      await resolver.create(module as unknown as AppModule, TestEvent);

      expect(LambdaHandler).toHaveBeenCalledWith(
        expect.anything(),
        'handler-TestEvent',
        expect.objectContaining({
          name: 'handler',
          pattern: { source: 'test.source' },
          suffix: 'event',
          principal: 'events.amazonaws.com',
        })
      );
    });
  });

  describe('afterCreate', () => {
    it('should call extend callback for internal event bus', async () => {
      const extendFn = vi.fn();

      const { stack } = setupTestingStackWithModule();
      const resolver = new EventRuleResolver({
        busName: 'orders-bus',
        extend: extendFn,
      });

      await resolver.beforeCreate(stack as unknown as AppStack);
      await resolver.afterCreate(stack as unknown as AppStack);

      expect(extendFn).toHaveBeenCalledTimes(1);
      expect(extendFn).toHaveBeenCalledWith(
        expect.objectContaining({
          scope: stack,
          eventBus: expect.anything(),
        })
      );
    });

    it('should call extend callback for external event bus', async () => {
      const extendFn = vi.fn();

      const { stack } = setupTestingStackWithModule();
      const resolver = new EventRuleResolver({
        busName: 'external-bus',
        isExternal: true,
        extend: extendFn,
      });

      await resolver.beforeCreate(stack as unknown as AppStack);
      await resolver.afterCreate(stack as unknown as AppStack);

      expect(extendFn).toHaveBeenCalledTimes(1);
      expect(extendFn).toHaveBeenCalledWith(
        expect.objectContaining({
          scope: stack,
          eventBus: expect.anything(),
        })
      );
    });

    it('should call extend for multiple buses', async () => {
      const extendA = vi.fn();
      const extendB = vi.fn();

      const { stack } = setupTestingStackWithModule();
      const resolver = new EventRuleResolver(
        { busName: 'bus-a', extend: extendA },
        { busName: 'bus-b', isExternal: true, extend: extendB }
      );

      await resolver.beforeCreate(stack as unknown as AppStack);
      await resolver.afterCreate(stack as unknown as AppStack);

      expect(extendA).toHaveBeenCalledTimes(1);
      expect(extendB).toHaveBeenCalledTimes(1);
    });

    it('should not fail when there are no extend callbacks', async () => {
      const { stack } = setupTestingStackWithModule();
      const resolver = new EventRuleResolver({ busName: 'simple-bus' });

      await resolver.beforeCreate(stack as unknown as AppStack);

      expect(() => resolver.afterCreate(stack as unknown as AppStack)).not.toThrow();
    });

    it('should not fail when there are no custom buses', async () => {
      const { stack } = setupTestingStackWithModule();
      const resolver = new EventRuleResolver();

      await resolver.beforeCreate(stack as unknown as AppStack);

      expect(() => resolver.afterCreate(stack as unknown as AppStack)).not.toThrow();
    });
  });
});
