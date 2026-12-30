# Real Estate Node.js Backend


## Features
- Authentication (JWT, Redis session/token cache)
- Role-based access: admin, owner, investor
- Modular structure: controllers, services, models, middlewares, validations, config, constants, utils
- MongoDB (Mongoose)
- Redis integration
- Centralized error handling
- Consistent API response format

## Folder Structure
```
src/
	config/
	constants/
	controllers/
	middlewares/
	models/
	routes/
	services/
	validations/
	utils/
.env.example
```

## Setup
1. Copy `.env.example` to `.env` and fill values
2. Install dependencies:
	```bash
	npm install
	```
3. Start the server:
	```bash
	npm run start
	```

## Example Endpoints
- `POST /api/auth/register` — Register user
- `POST /api/auth/login` — Login
- `GET /api/user/profile` — Get profile (auth required)
- `GET /api/user/all` — Get all users (admin only)

## Role-based Middleware
```js
const role = require('./src/middlewares/roleMiddleware');
router.get('/all', auth, role(['admin']), getAll);
```

## Redis Usage
- Blacklist JWTs: `bl_<token>`
- Store refresh tokens: `refresh_<userId>`

## Error Handling
- All errors handled by `middlewares/errorHandler.js`

## Coding Standards
- Async/await
- Modular separation
- Constants for roles/messages
- Joi for validation
- ESLint-compatible style
# rwa-backend
rwa-backend
