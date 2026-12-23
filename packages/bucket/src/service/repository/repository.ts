import {
  CopyObjectCommand,
  type CopyObjectCommandInput,
  DeleteObjectCommand,
  type DeleteObjectCommandInput,
  GetObjectCommand,
  type GetObjectCommandInput,
  ListObjectsV2Command,
  type ListObjectsV2CommandInput,
  type ListObjectsV2CommandOutput,
  PutObjectCommand,
  type PutObjectCommandInput,
} from '@aws-sdk/client-s3';
import type { ClassResource } from '@lafken/common';
import type { BucketProps } from '../../main';
import { client } from '../client/client';
import type {
  InputWithoutBucket,
  RepositoryOptions,
  RepositoryReturn,
} from './repository.types';
import { getBucketInformation, parseCopySource } from './repository.utils';

export const createRepository = <E extends ClassResource>(
  bucket: E,
  options: RepositoryOptions = {}
): RepositoryReturn<E> => {
  const { name } = getBucketInformation<BucketProps>(bucket);

  const bucketClient = options.client ?? client;

  return {
    putObject(props: InputWithoutBucket<PutObjectCommandInput>) {
      const command = new PutObjectCommand({
        Bucket: name,
        ...props,
      });
      return bucketClient.send(command);
    },
    getObject(props: InputWithoutBucket<GetObjectCommandInput>) {
      const command = new GetObjectCommand({
        Bucket: name,
        ...props,
      });

      return bucketClient.send(command);
    },
    deleteObject(props: InputWithoutBucket<DeleteObjectCommandInput>) {
      const command = new DeleteObjectCommand({
        Bucket: name,
        ...props,
      });

      return bucketClient.send(command);
    },
    copyObject(props: InputWithoutBucket<CopyObjectCommandInput>) {
      const command = new CopyObjectCommand({
        Bucket: name,
        ...props,
      });

      return bucketClient.send(command);
    },
    async moveObject(props: InputWithoutBucket<CopyObjectCommandInput>) {
      const source = parseCopySource(props.CopySource);

      await this.copyObject(props);
      await bucketClient.send(new DeleteObjectCommand(source));
    },
    async listObjects(props: InputWithoutBucket<ListObjectsV2CommandInput>) {
      let allContents: ListObjectsV2CommandOutput['Contents'] = [];
      let nextToken = props.ContinuationToken;

      do {
        const command: ListObjectsV2Command = new ListObjectsV2Command({
          Bucket: name,
          ...props,
          ContinuationToken: nextToken,
        });

        const response: ListObjectsV2CommandOutput = await bucketClient.send(command);
        allContents = [...allContents, ...(response.Contents || [])];
        nextToken = response.IsTruncated ? response.NextContinuationToken : undefined;
      } while (nextToken);

      return { Contents: allContents };
    },
  };
};
