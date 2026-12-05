import { Router } from 'express';
import passport from 'passport';
import * as authController from '../controllers/auth.controller';
import { env } from '../config/env';

const router = Router();

router.post('/register', authController.register);
router.post('/login', authController.login);

// 1. Start Google OAuth flow
router.get('/google', authController.googleStart);

// 2. Google redirects back here after consent
router.get(
  '/google/callback',
  passport.authenticate('google', {
    session: false,
    failureRedirect: `${env.frontendUrl}/login?error=google_auth_failed`,
  }),
  authController.googleCallback,
);

// 3. Exchange one-time Google OAuth code for tokens
router.post('/google/exchange', authController.exchangeGoogleCode);

// 4. Refresh access token
router.post('/refresh', authController.refresh);

// 5. Logout
router.post('/logout', authController.logout);

export default router;
