import { Router } from 'express';
import passport from 'passport';
import * as authController from '../controllers/auth.controller';
import { env } from '../config/env';

const router = Router();

router.post('/register', authController.register);
router.post('/login', authController.login);

// 1. Start Google OAuth flow
router.get(
  '/google',
  passport.authenticate('google', {
    scope: ['profile', 'email'],
    session: false,
  })
);

// 2. Google redirects back here after consent
router.get(
  '/google/callback',
  passport.authenticate('google', {
    session: false,
    failureRedirect: `${env.frontendUrl}/login?error=google_auth_failed`,
  }),
  authController.googleCallback
);

// 3. Refresh access token
router.post('/refresh', authController.refresh);

// 4. Logout
router.post('/logout', authController.logout);

export default router;