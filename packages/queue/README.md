# @lafken/queue

Define and consume Amazon SQS queues using TypeScript decorators. `@lafken/queue` lets you declare Standard and FIFO queues, map message data to typed handler parameters, and send messages at runtime through a built-in service client.

## Installation

```bash
npm install @lafken/queue
```

## Getting Started

Define a queue class with `@Queue`, add consumer methods with `@Standard` or `@Fifo`, and register everything through `QueueResolver`:

```typescript
import { createApp, createModule } from '@lafken/main';
import { QueueResolver } from '@lafken/queue/resolver';
import { Queue, Standard, Payload, Param, Event } from '@lafken/queue/main';

// 1. Define the message payload
@Payload()
export class OrderMessage {
  @Param({ source: 'attribute' })
  orderId: string;

  @Param({ source: 'body', parse: true })
  total: number;
}

// 2. Define the queue and its consumer
@Queue()
export class OrderQueue {
  @Standard({ batchSize: 5, visibilityTimeout: 60 })
  processOrder(@Event(OrderMessage) messages: OrderMessage[]) {
    for (const message of messages) {
      console.log(`Processing order ${message.orderId}`);
    }
  }
}

// 3. Register in a module
const orderModule = createModule({
  name: 'order',
  resources: [OrderQueue],
});

// 4. Add the resolver to the app
createApp({
  name: 'my-app',
  resolvers: [new QueueResolver()],
  modules: [orderModule],
});
```

`total` above receives the **entire** message body (parsed, since `parse: true`) — in this example the body sent is assumed to be just `49.99`, nothing wrapping it. `source: 'body'` never plucks one key out of a larger body; see [`@Param` Options](#param-options) below.

Each `@Standard` or `@Fifo` method becomes an independent Lambda function with its own SQS queue and event source mapping. The handler always receives an **array** of mapped payload objects — one per SQS record in the batch.

## Features

### Queue Class

Use the `@Queue` decorator to group related queue consumers in a single class. A queue class can contain multiple `@Standard` and `@Fifo` handlers:

```typescript
import { Queue, Standard, Fifo } from '@lafken/queue/main';

@Queue()
export class NotificationQueue {
  @Standard({ queueName: 'email-notifications' })
  sendEmail() {}

  @Fifo({ queueName: 'sms-notifications', contentBasedDeduplication: true })
  sendSms() {}
}
```

### Standard Queues

Use the `@Standard` decorator to create a standard (non-FIFO) SQS queue consumer. Messages are delivered at least once with best-effort ordering:

```typescript
@Standard({
  queueName: 'reports',
  batchSize: 10,
  visibilityTimeout: 120,
  maxConcurrency: 5,
})
generateReport(@Event(ReportMessage) messages: ReportMessage[]) {
  // Process up to 10 messages per invocation
  for (const message of messages) { ... }
}
```

If `queueName` is omitted, the method name is used as the queue name.

#### Standard Queue Options

| Option                | Type                                         | Description                                                                                                 |
| --------------------- | -------------------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| `queueName`           | `string`                                     | Queue name (defaults to the method name)                                                                    |
| `batchSize`           | `1–10`                                       | Number of messages per Lambda invocation                                                                    |
| `visibilityTimeout`   | `number`                                     | Seconds a message is hidden from other consumers while processing                                           |
| `deliveryDelay`       | `number`                                     | Seconds to delay message delivery after it is sent                                                          |
| `retentionPeriod`     | `number`                                     | Seconds messages are retained before automatic deletion                                                     |
| `maxMessageSizeBytes` | `number`                                     | Maximum message size in bytes                                                                               |
| `maxConcurrency`      | `number`                                     | Maximum concurrent Lambda invocations for this queue                                                        |
| `maxBatchingWindow`   | `number`                                     | Seconds to wait gathering messages into a batch before invoking                                             |
| `lambda`              | `object`                                     | Lambda-specific configuration (memory, timeout, etc.)                                                       |
| `dlq`                 | `{ maxReceiveCount, retentionPeriod? }`      | Dead Letter Queue config — see [Dead Letter Queue](#dead-letter-queue) below                                |
| `outputs`             | `ResourceOutputType<'arn' \| 'id' \| 'url'>` | Exports the queue's `arn`/`id`/`url` to SSM Parameter Store or a Terraform output                           |
| `ref`                 | `string`                                     | Registers the queue as a named global reference, retrievable via `Refs.resourceValue('queue::<ref>', attr)` |

### Dead Letter Queue

Set `dlq` to automatically create a Dead Letter Queue and configure a redrive policy on the main queue — messages that fail processing `maxReceiveCount` times are moved there instead of being retried forever:

```typescript
@Standard({
  queueName: 'orders',
  dlq: {
    maxReceiveCount: 3,
    retentionPeriod: 1209600, // 14 days
  },
})
processOrder(@Event(OrderMessage) messages: OrderMessage[]) { }
```

| Option            | Type     | Required | Description                                                |
| ----------------- | -------- | -------- | ---------------------------------------------------------- |
| `maxReceiveCount` | `number` | Yes      | Number of receives before a message is moved to the DLQ    |
| `retentionPeriod` | `number` | No       | Seconds the DLQ retains messages before automatic deletion |

### External Queues

Set `isExternal: true` to attach a consumer to a pre-existing SQS queue instead of creating one. The framework still creates the Lambda handler and event source mapping — it just skips creating the `SqsQueue` resource itself:

```typescript
@Standard({
  isExternal: true,
  queueName: 'shared-legacy-queue',
})
processLegacy(@Event(LegacyMessage) messages: LegacyMessage[]) { }
```

`queueName` also accepts a dynamic reference instead of a literal name, e.g. when the queue is owned by another resource in the same app:

```typescript
@Standard({
  isExternal: true,
  queueName: Refs.resourceValue('bucket::uploads::notification-queue', 'id'),
})
processExternalNotification(@Event(NotificationMessage) messages: NotificationMessage[]) { }
```

> [!NOTE]
> External queues don't support `dlq`, `outputs`, `visibilityTimeout`, `deliveryDelay`, `retentionPeriod`, or `maxMessageSizeBytes` — those only apply to queues the framework creates. `lambda` and the `SourceMappingProps` options (`batchSize`, `maxBatchingWindow`, `maxConcurrency`) still apply.

### FIFO Queues

Use the `@Fifo` decorator for FIFO (First-In-First-Out) queues. FIFO queues guarantee exactly-once processing and strict message ordering. The queue name automatically gets a `.fifo` suffix:

```typescript
@Fifo({
  queueName: 'payment-processing',
  contentBasedDeduplication: true,
  batchSize: 1,
})
processPayment(@Event(PaymentMessage) messages: PaymentMessage[]) {
  // Messages are processed in exact send order
  for (const message of messages) { ... }
}
```

FIFO queues support all standard queue options — including `dlq`, `outputs`, and `ref` (see [Dead Letter Queue](#dead-letter-queue) above) — plus:

| Option                      | Type                                    | Description                                                     |
| --------------------------- | --------------------------------------- | --------------------------------------------------------------- |
| `contentBasedDeduplication` | `boolean`                               | Use message content to generate deduplication IDs automatically |
| `dlq`                       | `{ maxReceiveCount, retentionPeriod? }` | Dead Letter Queue config, same shape as standard queues         |

> [!NOTE]
> FIFO queues automatically enable `ReportBatchItemFailures`, allowing partial batch failure reporting.

### Message Payload

Use `@Payload` on a class to define the structure of SQS messages. Decorate each property with `@Param` to specify where the value is extracted from in the SQS record:

```typescript
import { Payload, Param } from '@lafken/queue/main';

interface TaskDetails {
  taskName: string;
  dueDate: string;
}

@Payload()
export class TaskMessage {
  @Param({ source: 'attribute' })
  correlationId: string;

  @Param({ source: 'attribute', type: Number })
  priority: number;

  @Param({ source: 'body', parse: true })
  details: TaskDetails;
}
```

#### @Param Options

| Option   | Type                                | Default       | Description                                                                                             |
| -------- | ----------------------------------- | ------------- | ------------------------------------------------------------------------------------------------------- |
| `source` | `'attribute' \| 'body' \| 'record'` | `'attribute'` | Where to extract the value from the SQS record                                                          |
| `parse`  | `boolean`                           | `false`       | JSON-parse the message body before extraction (`'body'` only)                                           |
| `type`   | `String \| Number \| ...`           | inferred      | Data type of the extracted value                                                                        |
| `name`   | `string`                            | property name | Override the source field name used for extraction (`'attribute'` and `'record'` only — see note below) |

- **`source: 'attribute'`** — reads from SQS message attributes (supports `String` and `Number` types).
- **`source: 'body'`** — reads the message body. Set `parse: true` to JSON-parse it. Either way, the **entire** body — not a key inside it — is assigned to this property, which is why only one `source: 'body'` param is allowed per payload class (see below). Type it as whatever shape the body actually is: `String` when unparsed, or an object/array/class when `parse: true`.
- **`source: 'record'`** — reads a top-level SQS record field such as `messageId`, `receiptHandle`, `awsRegion`, etc. The `name` option accepts only valid `SQSRecordField` values and defaults to the property name.

> [!IMPORTANT]
> Only **one** `@Param` with `source: 'body'` is allowed per payload class — the whole message body can only be assigned to one property. `name` has no effect on `source: 'body'`.

#### `source: 'record'` — SQS Record Fields

Use `source: 'record'` to bind SQS envelope metadata (e.g. the message identifier or region) directly to a payload property. The available fields are:

| Field            | Description                                       |
| ---------------- | ------------------------------------------------- |
| `messageId`      | Unique identifier assigned by SQS to the message  |
| `receiptHandle`  | Token used to delete or extend message visibility |
| `md5OfBody`      | MD5 digest of the message body                    |
| `eventSource`    | Always `"aws:sqs"`                                |
| `eventSourceARN` | ARN of the source SQS queue                       |
| `awsRegion`      | AWS region where the queue resides                |

```typescript
import { Payload, Param } from '@lafken/queue/main';

@Payload()
export class AuditMessage {
  // property name matches record field → no 'name' needed
  @Param({ source: 'record' })
  messageId: string;

  // alias: property 'region' extracts record.awsRegion
  @Param({ source: 'record', name: 'awsRegion' })
  region: string;

  @Param({ source: 'attribute' })
  userId: string;
}
```

#### @Field Decorator

Use `@Field` to include a property in the payload schema without specifying an extraction source:

```typescript
import { Payload, Field } from '@lafken/queue/main';

@Payload()
export class SimpleMessage {
  @Field()
  action: string;

  @Field()
  timestamp: number;
}
```

### Consuming Messages

Bind a typed payload to a handler method using the `@Event` parameter decorator. Pass the payload class so the framework can automatically extract and map fields from every SQS record in the batch. The handler always receives an **array** of mapped objects:

```typescript
import { Queue, Standard, Event } from '@lafken/queue/main';

@Queue()
export class AlertQueue {
  @Standard({ queueName: 'alerts', batchSize: 5 })
  processAlert(@Event(AlertMessage) alerts: AlertMessage[]) {
    for (const alert of alerts) {
      console.log(`Alert from ${alert.source}: ${alert.message}`);
    }
  }
}
```

### Sending Messages

Use `QueueService` at runtime to send messages to any SQS queue:

```typescript
import { QueueService } from '@lafken/queue/service';

// Send a single message
await QueueService.sendMessage({
  url: 'https://sqs.us-east-1.amazonaws.com/123456789/orders',
  body: { orderId: 'ord-123', total: 49.99 },
  delay: 10,
});

// Send to a FIFO queue
await QueueService.sendMessage({
  url: 'https://sqs.us-east-1.amazonaws.com/123456789/payments.fifo',
  body: { paymentId: 'pay-456', amount: 100 },
  groupId: 'customer-789',
  deduplicationId: 'pay-456',
});
```

#### SendMessage Options

| Option            | Type                               | Description                                         |
| ----------------- | ---------------------------------- | --------------------------------------------------- |
| `url`             | `string`                           | Full SQS queue URL                                  |
| `body`            | `any`                              | Message body (automatically JSON-stringified)       |
| `attributes`      | `Record<string, string \| number>` | SQS message attributes                              |
| `delay`           | `number`                           | Delay in seconds before the message becomes visible |
| `groupId`         | `string`                           | Message group ID (FIFO queues only)                 |
| `deduplicationId` | `string`                           | Deduplication ID (FIFO queues only)                 |

### Sending Batch Messages

Send multiple messages in a single API call:

```typescript
import { QueueService } from '@lafken/queue/service';

await QueueService.sendBatchMessage({
  url: 'https://sqs.us-east-1.amazonaws.com/123456789/tasks',
  messages: [
    { body: { task: 'resize-image', fileId: 'f1' } },
    { body: { task: 'resize-image', fileId: 'f2' }, delay: 30 },
    { body: { task: 'generate-thumbnail', fileId: 'f3' } },
  ],
});
```

If SQS refuses any message, `sendBatchMessage` throws a `SendBatchError`. The other messages were already sent, so retry only those listed in `error.failed`, where `Id` is the index in `messages`:

```typescript
import { QueueService, SendBatchError } from '@lafken/queue/service';

try {
  await QueueService.sendBatchMessage({ url, messages });
} catch (error) {
  if (!(error instanceof SendBatchError)) throw error;

  const refused = error.failed.map(({ Id }) => messages[Number(Id)]);
}
```
