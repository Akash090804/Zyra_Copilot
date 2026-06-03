import 'dotenv/config';
import express, {
  Request,
  Response,
  NextFunction,
} from 'express';

import {
  copilotRequestSchema,
  copilotRequest,
} from './schemas/request';

import {
  runReportSchema,
  RunReport,
} from './schemas/response';

import { runAgentLoop } from './agent/loop';

const app = express();
const PORT = process.env.PORT || 3000;

app.use(express.json());

// ── Request logger ────────────────────────────────────────────────────────────
app.use(
  (
    req: Request,
    _res: Response,
    next: NextFunction,
  ) => {
    console.log(
      `[${new Date().toISOString()}] ${req.method} ${req.path}`,
    );

    next();
  },
);

// ── Health check ──────────────────────────────────────────────────────────────
app.get(
  '/health',
  (_req: Request, res: Response) => {
    res.json({
      status: 'ok',
      provider:
        process.env.LLM_PROVIDER ??
        'not set',
      model:
        process.env.LLM_MODEL ??
        'not set',
    });
  },
);

// ── Main endpoint ─────────────────────────────────────────────────────────────
app.post(
  '/ai/roadmap-copilot/run',
  async (
    req: Request<{}, {}, copilotRequest>,
    res: Response,
  ) => {
    console.log(
      '\n========== REQUEST RECEIVED ==========\n',
    );

    const parsed =
      copilotRequestSchema.safeParse(
        req.body,
      );

    if (!parsed.success) {
      console.error(
        '\n===== REQUEST VALIDATION FAILED =====',
      );

      console.error(
        JSON.stringify(
          parsed.error.format(),
          null,
          2,
        ),
      );

      console.error(
        '=====================================\n',
      );

      return res.status(400).json({
        success: false,
        error: 'Invalid request body',
        code: 'VALIDATION_ERROR',
        details:
          parsed.error.format(),
      });
    }

    let agentResult: RunReport;

    try {
      console.log(
        '✓ Request validated',
      );

      console.log(
        '✓ Running agent loop',
      );

      agentResult =
        await runAgentLoop(
          parsed.data,
        );
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Unknown error';

      console.error(
        '\n===== AGENT LOOP FAILED =====',
      );

      console.error(err);

      console.error(
        '=============================\n',
      );

      return res.status(500).json({
        success: false,
        error: 'Agent loop failed',
        code: 'AGENT_ERROR',
        details: msg,
      });
    }

    const validated =
      runReportSchema.safeParse(
        agentResult,
      );

    if (!validated.success) {
      console.error(
        '\n===== OUTPUT SCHEMA FAILED =====',
      );

      console.error(
        JSON.stringify(
          validated.error.flatten(),
          null,
          2,
        ),
      );

      console.error(
        '================================\n',
      );

      return res.status(500).json({
        success: false,
        error:
          'Response schema mismatch',
        code:
          'OUTPUT_SCHEMA_ERROR',
        details:
          validated.error.flatten(),
      });
    }

    console.log(
      '✓ Response schema validated',
    );

    return res
      .status(200)
      .json(validated.data);
  },
);

// ── 404 ───────────────────────────────────────────────────────────────────────
app.use(
  (
    _req: Request,
    res: Response,
  ) => {
    res.status(404).json({
      success: false,
      error: 'Not found',
      code: 'NOT_FOUND',
    });
  },
);

// ── Global error handler ──────────────────────────────────────────────────────
app.use(
  (
    err: any,
    _req: Request,
    res: Response,
    _next: NextFunction,
  ) => {
    console.error(
      '\n===== UNHANDLED ERROR =====',
    );

    console.error(err);

    console.error(
      '===========================\n',
    );

    const status =
      err.status ||
      err.statusCode ||
      500;

    return res.status(status).json({
      success: false,
      error:
        err.message ||
        'Internal server error',
      code:
        status === 400
          ? 'BAD_REQUEST'
          : 'INTERNAL_ERROR',
    });
  },
);

app.listen(PORT, () => {
  console.log(
    `✓ Zyra Copilot API running on http://localhost:${PORT}`,
  );

  console.log(
    `  Provider : ${
      process.env.LLM_PROVIDER ??
      'not set'
    }`,
  );

  console.log(
    `  Model    : ${
      process.env.LLM_MODEL ??
      'not set'
    }`,
  );

  console.log(
    '  Endpoint : POST /ai/roadmap-copilot/run',
  );
});

export default app;