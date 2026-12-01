import { Router } from 'express';
import { validate } from '../../middlewares/validate.js';
import { AuthController } from './auth.controller.js';
import { loginSchema } from './auth.validation.js';

export const authRouter = Router();

authRouter.post('/login', validate({ body: loginSchema }), AuthController.login);
authRouter.get('/me', AuthController.me);
authRouter.post('/refresh', AuthController.refresh);
authRouter.post('/logout', AuthController.logout);
