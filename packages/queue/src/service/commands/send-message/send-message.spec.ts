import { SendMessageCommand } from '@aws-sdk/client-sqs';
import { beforeEach, describe, expect, it, type Mock, vi } from 'vitest';
import { client } from '../../client/client';
import { SendMessage } from './send-message';

vi.mock('../../client/client', () => {
  return {
    client: {
      send: vi.fn(),
    },
  };
});

describe('SendMessage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('Should generate body and message attributes', async () => {
    const props = {
      url: 'https://sqs.us-east-1.amazonaws.com/123456789012/my-queue',
      body: { foo: 'bar' },
      attributes: { source: 'api', retries: 2 },
      delay: 10,
      groupId: 'group-1',
      deduplicationId: 'dedup-1',
    };

    const sendMessage = new SendMessage(props);

    (client.send as Mock).mockResolvedValueOnce({ MessageId: '123' });

    const result = await sendMessage.exec();

    expect(client.send).toHaveBeenCalledTimes(1);

    const commandInstance = (client.send as Mock).mock.calls[0][0];
    expect(commandInstance).toBeInstanceOf(SendMessageCommand);

    expect((commandInstance as SendMessageCommand).input).toEqual({
      QueueUrl: props.url,
      MessageBody: JSON.stringify(props.body),
      MessageAttributes: {
        source: { DataType: 'String', StringValue: 'api' },
        retries: { DataType: 'Number', StringValue: '2' },
      },
      DelaySeconds: 10,
      MessageGroupId: 'group-1',
      MessageDeduplicationId: 'dedup-1',
    });

    expect(result).toEqual({ MessageId: '123' });
  });

  it.each([0, false, '', null])('Should send the falsy body %j', async (body) => {
    await new SendMessage({ url: 'url', body }).exec();

    const { input } = (client.send as Mock).mock.calls[0][0] as SendMessageCommand;
    expect(input.MessageBody).toBe(JSON.stringify(body));
    expect(input.MessageAttributes).toBeUndefined();
  });

  it('Should send no body when it is undefined', async () => {
    await new SendMessage({ url: 'url' }).exec();

    const { input } = (client.send as Mock).mock.calls[0][0] as SendMessageCommand;
    expect(input.MessageBody).toBeUndefined();
  });
});
