import dotenv from 'dotenv';
dotenv.config();

function required(key: string): string {
  const value = process.env[key];
  if (!value) throw new Error(`Missing env variable: ${key}`);
  return value;
}

const nodeEnv = process.env.NODE_ENV || 'development';

export const env = {
  port: Number(process.env.PORT || 5000),
  nodeEnv,
  sessionDatabaseUrl: required('SESSION_DATABASE_URL'), // pooled Neon URL
  isProduction: (process.env.NODE_ENV || 'development') === 'production',

  frontendUrl: (process.env.FRONTEND_URL || 'http://localhost:3000').replace(
    /\/+$/,
    '',
  ),

  googleClientId: required('GOOGLE_CLIENT_ID'),
  googleClientSecret: required('GOOGLE_CLIENT_SECRET'),
  googleCallbackUrl:
    process.env.GOOGLE_CALLBACK_URL ||
    'http://localhost:5000/api/auth/google/callback',

  sessionSecret: required('SESSION_SECRET'),


  // 🔑 NEW: needed by connect-pg-simple to persist sessions in Neon
  databaseUrl: required('DATABASE_URL'),

  accessTokenSecret: required('ACCESS_TOKEN_SECRET'),
  refreshTokenSecret: required('REFRESH_TOKEN_SECRET'),
  accessTokenExpires: process.env.ACCESS_TOKEN_EXPIRES || '15m',
  refreshTokenExpires: process.env.REFRESH_TOKEN_EXPIRES || '7d',
};