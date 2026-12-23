<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="assets/logo-dark.png">
    <source media="(prefers-color-scheme: light)" srcset="assets/logo-light.png">
    <img src="assets/logo-light.png" alt="Lafken" width="320">
  </picture>
</p>

<p align="center">
  <a href="https://www.npmjs.com/package/@lafken/main"><img src="https://img.shields.io/npm/v/@lafken/main?color=cb3837&logo=npm" alt="npm version"></a>
  <a href="https://github.com/Hero64/lafken/actions/workflows/test.yml"><img src="https://github.com/Hero64/lafken/actions/workflows/test.yml/badge.svg" alt="CI"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-yellow.svg" alt="License: MIT"></a>
  <a href="https://nodejs.org"><img src="https://img.shields.io/node/v/@lafken/main" alt="Node"></a>
</p>

**A TypeScript framework for building serverless applications on AWS using decorators.**

Lafken simplifies AWS infrastructure by letting you define resources with decorators in your TypeScript code. Focus on your application logic while Lafken automatically generates and manages all the infrastructure using Terraform.

Lafken leverages [CDKTN](https://github.com/open-constructs/cdk-terrain) (formerly cdk-terrain) to transform application code into Terraform-based infrastructure.

If you find Lafken useful, please consider supporting the CDKTN project. Your support helps us grow the ecosystem and continue building better tools together.

## Key Features

- **Decorator-Based**: Define infrastructure with familiar TypeScript decorators
- **Type-Safe**: Full TypeScript support with autocomplete for resources
- **Zero Configuration**: Start building immediately with sensible defaults
- **Modular**: Organize resources into logical modules
- **Extensible**: Create custom resolvers for additional AWS services
- **Infrastructure as Code**: Infrastructure is version-controlled TypeScript code

## 🚀 Getting Started

### Installation

Create a new Lafken project:

```bash
npm create lafken@latest
```

Or install in an existing TypeScript project:

```bash
npm install @lafken/main @lafken/api @lafken/common
```

> [!NOTE]
> Lafken packages declare `cdktn`, `constructs`, and `@cdktn/provider-aws` as peer dependencies. If your package manager does not install them automatically (e.g. pnpm), add them explicitly:
>
> ```bash
> npm install cdktn constructs @cdktn/provider-aws
> ```

### System Requirements

- Node.js >= 22.13
- pnpm >= 11.14.0 (the repository is managed with `pnpm@11.14.0`)
- TypeScript >= 5.0 (with `experimentalDecorators` and `emitDecoratorMetadata` enabled)

## 📚 Core Concepts

Lafken works through three key components:

1. **Decorators**: Mark your classes and methods to define infrastructure (`@Api`, `@Get`, `@Queue`, etc.)
2. **Modules**: Group related resources together with shared configuration
3. **App**: Register modules and resolvers to generate your infrastructure

Here's the flow:

```
TypeScript Code (with decorators)
    ↓
Module (groups resources)
    ↓
App + Resolvers (processes decorators)
    ↓
Terraform Configuration (generated automatically)
```

## 💡 5-Minute Example

Here's a complete serverless API:

### 1. Define Your Resource

```ts
import { Api, Get, ApiRequest, PathParam, Event } from '@lafken/api/main';

@ApiRequest()
export class HelloRequestEvent {
  @PathParam()
  name: string;
}

@Api({
  path: '/hello',
})
export class HelloApi {
  @Get({
    path: '/{name}',
  })
  greet(@Event(HelloRequestEvent) event: HelloRequestEvent) {
    return {
      message: `Hello, ${event.name}!`,
    };
  }
}
```

### 2. Create a Module

```ts
import { createModule } from '@lafken/main';

export const helloModule = createModule({
  name: 'hello-module',
  resources: [HelloApi],
});
```

### 3. Create Your App

```ts
import { createApp } from '@lafken/main';
import { ApiResolver } from '@lafken/api/resolver';

createApp({
  name: 'hello-app',
  resolvers: [new ApiResolver()],
  modules: [helloModule],
});
```

That's it! Lafken generates all the AWS infrastructure:

- API Gateway REST API
- Lambda function
- IAM roles with least-privilege permissions
- Terraform configuration

## 🔧 Advanced Features

### Environment Variables

Define environment variables for your Lambda functions with support for static and dynamic values:

```ts
import { getResourceValue, getSSMValue } from '@lafken/common';

@Api({ path: '/users' })
export class UserApi {
  @Get({
    path: '/{id}',
    lambda: {
      env: {
        // Static value
        APP_NAME: 'my-app',

        // Environment variable
        DEBUG: process.env.DEBUG || 'false',

        // Dynamic reference to another resource
        TABLE_NAME: getResourceValue('dynamo::users', 'name'),

        // AWS Systems Manager Parameter Store
        API_KEY: getSSMValue('/my-app/api-key'),
      },
    },
  })
  getUser() {
    /* ... */
  }
}
```

### Type-Safe Resource References

Enable TypeScript autocomplete for your infrastructure:

Create `lafken-types.d.ts` in your project root and extend the two interfaces from `@lafken/common`:

- **`SharedResourceNames`** — resources defined and owned by your application
- **`SharedReferenceResources`** — resources from external stacks that your app references

```ts
declare module '@lafken/common' {
  // Resources defined in this application
  interface SharedResourceNames {
    api: 'my-api';
    'api-authorizer': 'cognito-auth' | 'custom-auth';
    lambda: 'my-function';
    queue: 'my-queue';
    bucket: 'my-bucket';
    dynamo: 'my-table';
    'state-machine': 'my-workflow';
    'user-pool': 'my-user-pool';
    'user-pool-client': 'my-user-pool-client';
  }

  // Resources from external stacks referenced by this application
  interface SharedReferenceResources {
    dynamo: 'shared-table';
    queue: 'shared-queue';
    'user-pool': 'shared-user-pool';
    'state-machine': 'shared-workflow';
    'event-bus': 'shared-event-bus';
    'event-rule': 'shared-event-rule';
    schedule: 'shared-schedule';
    lambda: 'shared-function';
  }
}

export {};
```

Each key is a resource scope, and the value is a union of valid resource names for that scope. Only include the scopes your application actually uses.

Now you get full autocomplete:

```ts
getResourceValue('dynamo::my-table', 'arn'); // ✓ TypeScript knows this is valid
getResourceValue('dynamo::invalid', 'arn'); // ✗ TypeScript error
```

### More Reference Functions

Besides `getResourceValue` and `getSSMValue`, `@lafken/common` exposes `getAccountId`, `getCallerArn`, `getRegion`, `getPartition`, `getDnsSuffix`, `fn` (Terraform built-in functions) and `token` (Terraform token utilities) — all safe to call directly anywhere a resource or lambda config value is expected. See [`@lafken/common`'s README](packages/common/README.md#cross-resource-references) for the full list.

### Creating Custom Resolvers

Extend Lafken with your own AWS services:

```ts
import { ResolverType } from '@lafken/resolver';

export class MyServiceResolver implements ResolverType {
  async beforeCreate(scope) {
    /* Shared resources */
  }
  async create(module, resource) {
    /* Process resource */
  }
  async afterCreate(scope) {
    /* Configure integrations */
  }
}
```

## 📖 Complete Package Documentation

Lafken is organized into focused packages. Here's what each does:

| Package                   | Purpose                                       |
| ------------------------- | --------------------------------------------- |
| **@lafken/main**          | Core engine - create apps and modules         |
| **@lafken/api**           | REST APIs with API Gateway                    |
| **@lafken/queue**         | SQS queues and message processing             |
| **@lafken/event**         | EventBridge event rules and buses             |
| **@lafken/pubsub**        | AppSync Events channels for real-time pub/sub |
| **@lafken/schedule**      | Scheduled Lambda functions                    |
| **@lafken/state-machine** | Step Functions workflows                      |
| **@lafken/bucket**        | S3 bucket management                          |
| **@lafken/dynamo**        | DynamoDB tables                               |
| **@lafken/auth**          | Cognito authentication                        |
| **@lafken/standalone**    | Standalone Lambda functions                   |
| **@lafken/resolver**      | Base utilities for creating resolvers         |
| **@lafken/common**        | Decorators and type utilities                 |

**View full documentation for each package:**

- [Main Module](packages/main/README.md) - Application setup and configuration
- [API Module](packages/api/README.md) - Create REST APIs
- [Queue Module](packages/queue/README.md) - SQS queues and workers
- [Event Module](packages/event/README.md) - EventBridge event rules
- [PubSub Module](packages/pubsub/README.md) - AppSync Events channels
- [Schedule Module](packages/schedule/README.md) - Scheduled tasks
- [State Machine Module](packages/state-machine/README.md) - Step Functions
- [Bucket Module](packages/bucket/README.md) - S3 buckets
- [Dynamo Module](packages/dynamo/README.md) - DynamoDB tables
- [Auth Module](packages/auth/README.md) - Cognito setup
- [Standalone Module](packages/standalone/README.md) - Standalone Lambda functions
- [Resolver Module](packages/resolver/README.md) - Create custom resolvers
- [Common Module](packages/common/README.md) - Utilities and decorators

## 🤝 Contributing

We welcome contributions! Here are some ways to help:

- **Report Bugs**: Use the [bug report template](https://github.com/Hero64/lafken/issues/new?template=bug_report.md)
- **Suggest Features**: Use the [feature request template](https://github.com/Hero64/lafken/issues/new?template=feature_request.md)
- **Improve Docs**: Open a [documentation issue](https://github.com/Hero64/lafken/issues/new?template=documentation.md)
- **Submit Code**: Read our [Contributing Guide](CONTRIBUTING.md)

## 🛡️ Security

Found a security vulnerability? Please report it responsibly via [SECURITY.md](SECURITY.md). Do not open public issues for security vulnerabilities.

## 📜 License

MIT License - see [LICENSE](LICENSE) file for details.

## ❓ Need Help?

- **GitHub Discussions**: [Ask questions and share ideas](https://github.com/Hero64/lafken/discussions)
- **GitHub Issues**: [Report bugs or request features](https://github.com/Hero64/lafken/issues)
- **Code of Conduct**: Please review our [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md)

---

**Happy building with Lafken! 🚀**
