# Inglorious Demo Project

A full-featured Node.js task management REST API built with Express. This is a demo project showcasing clean architecture, layered design, and best practices for building scalable Node.js applications.

## Repository

https://github.com/kochumvk/inglorious-demo-project

## Overview

The Inglorious Demo Project implements a task management system where users can:

- Register and authenticate with JWT tokens
- Create and manage projects
- Create, assign, and track tasks within projects
- Add comments to tasks
- Receive notifications for task updates

## Tech Stack

- **Runtime**: Node.js 18+
- **Framework**: Express.js
- **Authentication**: JSON Web Tokens (JWT)
- **Validation**: express-validator
- **Logging**: Winston
- **Testing**: Jest + Supertest
- **Linting**: ESLint + Prettier

## Project Structure

```
inglorious-demo-project/
├── index.js                  # Application entry point
├── src/
│   ├── app.js                # Express app factory
│   ├── config/               # Configuration modules
│   ├── controllers/          # Request handlers
│   ├── middleware/           # Express middleware
│   ├── models/               # Data models
│   ├── routes/               # Route definitions
│   ├── services/             # Business logic layer
│   └── utils/                # Shared utilities
└── tests/
    ├── unit/                 # Unit tests
    └── integration/          # Integration tests
```

## Getting Started

### Prerequisites

- Node.js 18 or higher
- npm 9 or higher

### Installation

```bash
git clone https://github.com/kochumvk/inglorious-demo-project.git
cd inglorious-demo-project
npm install
```

### Environment Variables

Copy the example env file and fill in values:

```bash
cp .env.example .env
```

Key variables:

| Variable | Description | Default |
|----------|-------------|---------|
| `PORT` | Server port | `3000` |
| `NODE_ENV` | Environment | `development` |
| `JWT_SECRET` | JWT signing secret | — |
| `JWT_EXPIRES_IN` | Token expiry | `7d` |
| `LOG_LEVEL` | Winston log level | `info` |

### Running

```bash
# Development (with auto-reload)
npm run dev

# Production
npm start
```

### Testing

```bash
# All tests
npm test

# Unit tests only
npm run test:unit

# Integration tests only
npm run test:integration

# Coverage report
npm run test:coverage
```

### Linting

```bash
# Check
npm run lint

# Auto-fix
npm run lint:fix

# Format
npm run format
```

## API Endpoints

### Authentication

| Method | Path | Description |
|--------|------|-------------|
| `POST` | `/api/auth/register` | Register a new user |
| `POST` | `/api/auth/login` | Login and receive JWT |
| `POST` | `/api/auth/refresh` | Refresh access token |
| `POST` | `/api/auth/logout` | Invalidate token |

### Users

| Method | Path | Description |
|--------|------|-------------|
| `GET` | `/api/users` | List users (admin) |
| `GET` | `/api/users/:id` | Get user by ID |
| `PUT` | `/api/users/:id` | Update user |
| `DELETE` | `/api/users/:id` | Delete user |

### Projects

| Method | Path | Description |
|--------|------|-------------|
| `GET` | `/api/projects` | List projects |
| `POST` | `/api/projects` | Create project |
| `GET` | `/api/projects/:id` | Get project |
| `PUT` | `/api/projects/:id` | Update project |
| `DELETE` | `/api/projects/:id` | Delete project |
| `GET` | `/api/projects/:id/members` | List project members |
| `POST` | `/api/projects/:id/members` | Add member to project |

### Tasks

| Method | Path | Description |
|--------|------|-------------|
| `GET` | `/api/tasks` | List tasks |
| `POST` | `/api/tasks` | Create task |
| `GET` | `/api/tasks/:id` | Get task |
| `PUT` | `/api/tasks/:id` | Update task |
| `DELETE` | `/api/tasks/:id` | Delete task |
| `PATCH` | `/api/tasks/:id/status` | Update task status |
| `POST` | `/api/tasks/:id/assign` | Assign task to user |

### Comments

| Method | Path | Description |
|--------|------|-------------|
| `GET` | `/api/tasks/:taskId/comments` | List comments on task |
| `POST` | `/api/tasks/:taskId/comments` | Add comment |
| `PUT` | `/api/comments/:id` | Update comment |
| `DELETE` | `/api/comments/:id` | Delete comment |

## Architecture

The project follows a layered architecture:

1. **Routes** — define HTTP endpoints and attach middleware
2. **Controllers** — handle HTTP request/response cycle, delegate to services
3. **Services** — contain all business logic, call models
4. **Models** — define data structures and validation
5. **Middleware** — cross-cutting concerns: auth, error handling, rate limiting, validation
6. **Utils** — shared helpers: logging, crypto, pagination, formatting

## Contributing

1. Fork the repository
2. Create a feature branch (`git checkout -b feature/my-feature`)
3. Commit your changes (`git commit -m 'Add my feature'`)
4. Push to the branch (`git push origin feature/my-feature`)
5. Open a Pull Request

## License

MIT
