import express from 'express';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import session from 'express-session';
import passport from 'passport';
import connectPgSimple from 'connect-pg-simple';

import { env } from './config/env';
import './config/passport';
import routes from './routes';
import { errorHandler, notFound } from './middleware/error.middleware';

const app = express();

// Trust Render's reverse proxy so secure cookies / req.secure / req.ip work.
app.set('trust proxy', 1);

// CORS — frontend must send credentials for the refresh/session cookie.
app.use(
  cors({
    origin: env.frontendUrl, // e.g. https://clickup-fontend.vercel.app
    credentials: true,
  })
);

app.use(express.json());
app.use(cookieParser());

// Persistent session store in Neon (Postgres)
const PgSession = connectPgSimple(session);

app.use(
  session({
    secret: env.sessionSecret,
    resave: false,
    saveUninitialized: false,
    name: 'sid',
    proxy: true, // honors trust proxy
    cookie: {
      secure: env.isProduction,                 // must be true on Render (HTTPS)
      httpOnly: true,
      sameSite: env.isProduction ? 'none' : 'lax', // 🔑 required for cross-site
      maxAge: 7 * 24 * 60 * 60 * 1000,           // 7 days
    },
    store: new PgSession({
      conString: env.sessionDatabaseUrl,         // pooled Neon URL, with ?sslmode=require
      createTableIfMissing: true,
      tableName: 'session',
    }),
  })
);

app.use(passport.initialize());
app.use(passport.session());

// Health check
app.get('/health', (_req, res) => {
  res.json({ status: 'OK', service: 'backend', env: env.nodeEnv });
});

// API
app.use('/api', routes);

// 404 + errors
app.use(notFound);
app.use(errorHandler);

export default app;