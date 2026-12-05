import passport from 'passport';
import { Strategy as GoogleStrategy, Profile } from 'passport-google-oauth20';
import { env } from './env';
import { AuthService } from '../services/auth.service';

passport.use(
  new GoogleStrategy(
    {
      clientID: env.googleClientId,
      clientSecret: env.googleClientSecret,
      callbackURL: env.googleCallbackUrl,
    },
    async (_accessToken, _refreshToken, profile: Profile, done) => {
      try {
        const primaryEmail = profile.emails?.[0];
        const email = primaryEmail?.value?.trim().toLowerCase();
        if (!email) return done(new Error('Google account has no email'));

        const jsonProfile = profile._json as { email_verified?: boolean } | undefined;
        const emailVerified =
          (primaryEmail as { verified?: boolean } | undefined)?.verified !== false &&
          jsonProfile?.email_verified !== false;
        if (!emailVerified) {
          return done(new Error('Google account email is not verified'));
        }

        const user = await AuthService.handleGoogleLogin({
          googleId: profile.id,
          email,
          name: profile.displayName?.trim() || email.split('@')[0],
          avatarUrl: profile.photos?.[0]?.value,
        });

        return done(null, {
          ...user,
          avatar: user.avatarUrl,
          provider: user.passwordHash ? 'local' : 'google',
        });
      } catch (err) {
        return done(err as Error);
      }
    },
  ),
);

// These are only for the OAuth handshake (session), not for API auth.
passport.serializeUser((user: Express.User, done) => done(null, user.id));
passport.deserializeUser((id: string, done) => done(null, { id } as Express.User));

export default passport;
