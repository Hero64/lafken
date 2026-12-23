import { type BatchResultErrorEntry, SendMessageBatchCommand } from '@aws-sdk/client-sqs';

import { client } from '../../client/client';
import { SendMessageBase } from '../send-message-base/send-message-base';
import type { SendMessagesBatchProps } from './send-message-batch.types';

/**
 * Thrown when SQS refuses some messages of a batch. The others were sent, so
 * retry only the ones in `failed`; each `Id` is the message's index in `messages`.
 */
export class SendBatchError extends Error {
  override name = 'SendBatchError';

  constructor(public failed: BatchResultErrorEntry[]) {
    const details = failed.map(({ Id, Code }) => `${Id} (${Code})`).join(', ');
    super(`SQS refused ${failed.length} batch message(s): ${details}`);
  }
}

export class SendMessageBatch extends SendMessageBase {
  constructor(private props: SendMessagesBatchProps) {
    super();
  }

  async exec() {
    const command = new SendMessageBatchCommand({
      QueueUrl: this.props.url,
      Entries: this.props.messages.map((message, index) => ({
        Id: index.toString(),
        MessageBody: this.getBody(message.body),
        MessageAttributes: this.getAttributes(message.attributes),
        DelaySeconds: message.delay,
        MessageGroupId: message.groupId,
        MessageDeduplicationId: message.deduplicationId,
      })),
    });

    const response = await client.send(command);

    if (response.Failed?.length) {
      throw new SendBatchError(response.Failed);
    }

    return response;
  }
}
