# Contributing to Lafken

Thank you for your interest in contributing to Lafken! This document provides guidelines and instructions for contributing to the project.

## 📋 Code of Conduct

This project adheres to the [Contributor Covenant Code of Conduct](https://www.contributor-covenant.org/version/2/0/code_of_conduct/). By participating, you are expected to uphold this code.

## 🚀 Getting Started

### Setting Up Your Development Environment

1. **Fork the repository**

   ```bash
   git clone https://github.com/your-username/lafken.git
   cd lafken
   ```

2. **Install dependencies**

   ```bash
   pnpm install
   ```

3. **Verify everything works**

   ```bash
   pnpm build
   pnpm test
   pnpm lint
   ```

### System Requirements

- **Node.js**: >= 22.13
- **pnpm**: >= 11.14.0 (the repository is managed with `pnpm@11.14.0`)
- **Git**: Recent version

## 🐛 Reporting Bugs

### Before You Report

- Verify that the bug still exists in the latest version
- Search existing issues to avoid duplicates
- Gather information about your environment

### Creating a Bug Report

1. Go to [Issues](https://github.com/Hero64/lafken/issues)
2. Click **New Issue**
3. Select the "🐛 Report a Bug" template
4. Complete all required fields

**Important Information to Include:**

- Lafken version
- Operating System
- Node.js version
- Affected packages
- Clear steps to reproduce
- Expected vs actual behavior

## ✨ Requesting Features

### Before You Request

- Verify that the feature doesn't already exist
- Search discussions for something similar
- Consider the impact on the project

### Creating a Feature Request

1. Go to [Issues](https://github.com/Hero64/lafken/issues)
2. Click **New Issue**
3. Select the "✨ Request a Feature" template
4. Complete the template with:
   - Clear description of the problem
   - Proposed solution
   - Usage examples
   - Impact on the API

## 📚 Improving Documentation

Documentation is as important as code. You can:

1. Report documentation errors
2. Suggest new examples
3. Improve clarity
4. Translate documentation

To report documentation issues:

- Use the "📚 Documentation" template
- Include the exact location of the problem
- Suggest a solution if possible

## 💻 Making a Pull Request

### Before You Start

1. **Create a branch** from `main`

   ```bash
   git checkout -b fix/descriptive-name
   # or
   git checkout -b feature/descriptive-name
   ```

2. **Make your changes** focusing on a specific aspect

3. **Write or update tests**

   ```bash
   pnpm test
   ```

4. **Format your code**

   ```bash
   pnpm format
   pnpm lint
   ```

5. **Verify types**

   ```bash
   pnpm check-types
   ```

### Commit Message Guidelines

We follow **Conventional Commits** specification for all commits. This ensures clear history and enables automatic changelog generation.

**Format:**

```
<type>(<optional-scope>): <subject>
```

**Type:** Must be one of:

- `feat` - A new feature
- `fix` - A bug fix
- `docs` - Documentation changes
- `style` - Code style changes (formatting, etc.)
- `refactor` - Code refactoring without changing behavior
- `perf` - Performance improvements
- `test` - Adding or updating tests
- `chore` - Maintenance tasks, dependencies
- `ci` - CI/CD configuration changes
- `revert` - Revert a previous commit

**Scope:** Optional, should indicate the affected package (e.g., `api`, `resolver`, `queue`)

**Subject:**

- Use lowercase (except proper nouns)
- No period at the end
- Imperative mood ("add" not "added" or "adds")
- Max 100 characters
- Clear and concise

**Examples:**

```bash
feat(api): add support for CORS headers
fix(resolver): handle null values in Lambda environment
docs: update installation instructions
test(queue): improve event handler coverage
chore: upgrade TypeScript to 5.9.3
```

The commit message format is validated automatically via `commitlint` when you commit.

### Submitting a Pull Request

1. **Ensure it's up to date**

   ```bash
   git fetch origin
   git rebase origin/main
   ```

2. **Push to your fork**

   ```bash
   git push origin fix/descriptive-name
   ```

3. **Go to GitHub and create a Pull Request**
   - Use the PR template
   - Reference related issues
   - Clearly describe what your PR does

### Pull Request Guidelines

- **Keep PRs small and focused**
- **One feature or fix per PR**
- **Write clear commit messages**
- **Add tests for new features**
- **Update documentation if needed**

## 📦 Project Structure

```
lafken/
├── packages/          # Main packages
│   ├── api/          # REST API resolver
│   ├── queue/        # SQS queue resolver
│   ├── event/        # EventBridge resolver
│   ├── schedule/     # EventBridge scheduler
│   ├── state-machine/# Step Functions resolver
│   ├── bucket/       # S3 bucket resolver
│   ├── dynamo/       # DynamoDB resolver
│   ├── auth/         # Cognito auth resolver
│   ├── resolver/     # Base resolver interface
│   ├── common/       # Utilities and decorators
│   └── main/         # Core engine
├── apps/
│   └── example/      # Example application
├── .github/          # GitHub workflows and templates
├── configs/          # Shared configuration
└── turbo.json        # Turbo configuration
```

## 🧪 Testing

### Running Tests

```bash
# All tests
pnpm test

# With coverage
pnpm test:coverage

# In watch mode
pnpm test --watch

# For a specific package
pnpm --filter @lafken/api test
```

### Coverage

Every published package measures itself and enforces its own thresholds:

```bash
pnpm test:coverage                       # all packages, fails under threshold
pnpm --filter @lafken/api test:coverage  # just one
node scripts/coverage-report.js          # one table out of the 12 reports
```

Each package writes `packages/<name>/coverage/` (gitignored); open
`index.html` there to see which lines are missing. The 📊 Coverage job on CI
prints the same table in its summary and uploads the HTML reports as an
artifact; it runs on one Node version only, since coverage measures which lines
the suite reaches and that does not change between releases. The `Total` row is
weighted by size, not an average of the twelve percentages.

The thresholds live in each package's `vitest.config.mts` and are set two
points below what the package already reaches. **They are a ratchet.** Raise
them when coverage improves; if a change pushes a package below its floor, add
the missing tests rather than lowering the number. Everything shared — the
provider, what is included and excluded, the reporters — lives in
`vitest.coverage.mts` at the repository root.

`.types.ts`, `index.ts` and `*.d.ts` files are excluded: they compile to
nothing, so they would report as uncovered and distort every number.
`apps/example` is not measured — it exercises the framework as a user would,
which says nothing about the framework's own tests.

### Writing Tests

- Use [Vitest](https://vitest.dev/)
- Place tests near the code they test
- Use descriptive names
- Test edge cases
- Keep tests independent and focused

## 🎨 Code Style

### Biome for Formatting

```bash
pnpm format          # Format code
pnpm lint            # Check linting
```

### TypeScript

- Use explicit types
- Avoid `any`
- Check types: `pnpm check-types`

### Commits

Use descriptive commit messages:

```
feat: add new decorator support
fix: resolve issue with Lambda binding
docs: update API documentation
test: add tests for event resolver
chore: update dependencies
```

Supported conventional formats:

- `feat`: New feature
- `fix`: Bug fix
- `docs`: Documentation changes
- `test`: Add or update tests
- `chore`: Build, dependency changes, etc.

## 📖 Documentation

### Updating Documentation

1. README.md in packages
2. Inline code comments
3. Examples in apps/example
4. Copilot instructions (copilot-instructions.md)

### Documentation Style

- Use clear markdown
- Include code examples
- Explain the "why" not just the "what"
- Keep documentation updated with code changes

## 🔄 Review Process

1. **GitHub Actions** automatically checks:
   - Linting
   - Tests
   - Type checking

2. **Maintainers** will review:
   - Code quality
   - Alignment with project direction
   - Change impact
   - Documentation

3. **Requested changes**:
   - Implement the changes
   - Push to the same branch
   - The PR will update automatically

## 🚀 Releasing

Only maintainers cut releases. Everything runs through the **🚀 Release**
workflow on GitHub Actions — nothing is published from a laptop, and the repo
holds no npm token: publishing authenticates with npm through OIDC
(trusted publishing).

All 12 `@lafken/*` packages share a single version. There are no per-package
releases.

### 1. Prepare the changelog

The workflow refuses to publish a version whose section is missing from
`CHANGELOG.md`:

```bash
node scripts/changelog-section.js 0.16.0   # must print the section
```

Add a `## 0.16.0` block at the top of `CHANGELOG.md`, above the previous
version, with `### Minor Changes` before `### Patch Changes`. Only user-visible
changes to published packages belong there — CI, tooling and `apps/example`
are left out. Merge the changelog to `main` before releasing.

### 2. Run the workflow

**Actions → 🚀 Release → Run workflow**, on `main`:

| Input     | Value                                               |
| --------- | --------------------------------------------------- |
| `version` | the exact version, e.g. `0.16.0` or `0.16.0-beta.0` |
| `dry_run` | `true` first, then `false` for the real run         |

A version with a pre-release suffix (`-beta.0`) publishes under the `next`
dist-tag; everything else publishes under `latest`. The workflow refuses a
version whose tag already exists.

The dry run builds, tests, packs and exercises the OIDC handshake, but pushes
nothing and publishes nothing. Run it whenever a release is not routine.

### 3. What the workflow does

1. Validates the version and extracts its `CHANGELOG.md` section
2. Lint → build → check types → test
3. Bumps every `packages/*/package.json` with `scripts/set-version.js`
4. Commits `chore(release): <version>` and tags it
5. Pushes the commit to `chore/release-<version>` — **before** publishing, so a
   rejected push never leaves npm ahead of the repo
6. Publishes all packages to npm (`pnpm -r publish`, provenance included)
7. Pushes the tag and creates the GitHub release from the changelog section
8. Opens a pull request from `chore/release-<version>` into `main`

### 4. Merge the release pull request

The bump reaches `main` through that PR, like any other change — the default
branch is protected and the workflow does not write to it directly. Merge it
with a **merge commit**, not a squash: a squash would rewrite the commit the
tag points at and leave the tag dangling outside the history of `main`.

## 🎯 Areas of Focus

We're looking for help in:

- **New Resolvers**: Support for more AWS services
- **Documentation**: Guides, tutorials, examples
- **Tests**: Better coverage and edge cases
- **Performance**: Optimizations and benchmarks
- **Bug Fixes**: From reported issues
- **DevX**: Improving developer experience

## 📞 Getting Help

- **Issues and Discussions**: [GitHub Discussions](https://github.com/Hero64/lafken/discussions)
- **Code Review**: Ask in your PR
- **Architecture Design**: Open a discussion

## 📝 License

This project is under MIT License. By contributing, you agree that your contributions are under this license.

## 🙏 Acknowledgments

Thank you for contributing to Lafken! Your work makes this project better for everyone.

---

**Questions?** Open a [discussion](https://github.com/Hero64/lafken/discussions) or [issue](https://github.com/Hero64/lafken/issues).
