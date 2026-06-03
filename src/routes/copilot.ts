import { Router } from 'express';
import { copilotRequestSchema } from '../schemas/request';
import { runReportSchema } from '../schemas/response';
import { runAgentLoop } from '../agent/loop';

const router = Router();
router.post('/run', async (req, res) => {
  try {
    const request =
      copilotRequestSchema.parse(req.body);

    const result =
      await runAgentLoop(request);

    const validated =
      runReportSchema.parse(result);

    return res.status(200).json(validated);

  } catch (err: unknown) {

    if (err instanceof Error) {

      return res.status(400).json({
        success: false,
        error: 'INVALID_REQUEST',
        message: err.message,
      });

    }

    return res.status(500).json({
      success: false,
      error: 'INTERNAL_SERVER_ERROR',
      message: 'Unexpected failure',
    });
  }
});