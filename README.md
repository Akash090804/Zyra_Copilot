# Zyra Copilot

AI-powered Roadmap Copilot that updates learning roadmaps through natural language requests using a tool-calling agent architecture.

The system combines structured tool execution, context management, retry handling, guardrails, and deterministic fallback logic to provide reliable roadmap modifications while remaining transparent and traceable.

---

# Features

* Multi-step AI agent execution
* Tool-calling workflow
* Context window management
* Token-budget aware execution
* Roadmap retrieval and updates
* Knowledge base search
* Guardrail-protected modifications
* Retry handling for invalid model outputs
* Deterministic fallback execution
* Structured execution traces
* Zod-based request/response validation

---
# Deplyment 
Live Deployment:
https://zyra-copilot-1.onrender.com

Health Check:
https://zyra-copilot-1.onrender.com/health

# Architecture

```text
User Request
      │
      ▼
Express API
      │
      ▼
Request Validation
      │
      ▼
Agent Loop
      │
      ├── Context Builder
      ├── LLM (Groq)
      ├── Tool Dispatcher
      ├── Retry Handler
      └── Fallback Handler
      │
      ▼
Run Report
```

The agent follows a controlled execution loop to ensure reliable tool usage and complete execution traces.

---


## Architecture Diagram

![Roadmap Copilot Agent Architecture](agent_architecture_flow.svg)


# Tool Sequence

To guarantee assignment compliance, the agent automatically executes the following required tools before free-form reasoning:

```text
get_user_profile
    ↓
get_roadmap
    ↓
search_kb
```

After these steps, the model may call:

```text
update_roadmap_month
finish
```

---

# Tech Stack

## Backend

* Node.js
* Express
* TypeScript

## Validation

* Zod

## LLM

* Groq
* Llama 3.3 70B Versatile

## Testing

* Vitest

---

# Project Structure

```text
zyra_copilot/
│
├── data/
│   ├── catalog.json
│   ├── kb.json
│   ├── profile.json
│   └── roadmap.json
│
├── eval/
│   ├── roadmap_mlops_save.json
│   ├── run_report.schema.json
│   └── trajectory_rules.json
│
├── examples/
│   ├── request.json
│   └── response.json
│
├── src/
│   ├── agent/
│   │   ├── context.ts
│   │   ├── fallback.ts
│   │   └── loop.ts
│   │
│   ├── llm/
│   │   ├── client.ts
│   │   └── providers/
│   │
│   ├── prompts/
│   │   ├── system.ts
│   │   └── retry.ts
│   │
│   ├── routes/
│   │   └── copilot.ts
│   │
│   ├── schemas/
│   │   ├── request.ts
│   │   └── response.ts
│   │
│   ├── tools/
│   │
│   └── index.ts
│
├── tests/
├── DESIGN.md
└── README.md
```

---

# Installation

Clone the repository:

```bash
git clone <repo-url>
cd zyra_copilot
```

Install dependencies:

```bash
npm install
```

Create a `.env` file:

```env
GROQ_API_KEY=your_key_here

LLM_PROVIDER=groq
LLM_MODEL=llama-3.3-70b-versatile
```

---

# Running the Server

Development mode:

```bash
npm run dev
```

Production build:

```bash
npm run build
npm start
```

Server:

```text
http://localhost:3000
```

Endpoint:

```text
POST /ai/roadmap-copilot/run
```

---

# Running Tests

Run all tests:

```bash
npm test
```

Expected output:

```text
Test Files: 5 passed
Tests: 6 passed
```

---

# Evaluation Check

Run assignment validation:

```bash
npm run check
```

Expected output:

```text
PASS
```

---

# Example Request

```json
{
  "user_message": "Add MLOps to month 4 of my data science roadmap and save it.",
  "session_history": [],
  "token_budget_per_model_call": 3500,
  "max_steps": 8
}
```

---

# Example Response

```json
{
  "success": true,
  "final_message": "Added MLOps to month 4 of your data science roadmap and saved it.",
  "roadmap_updated": true,
  "slug": "priya-ds-2026"
}
```

---

# Design Highlights

## Context Management

* Token estimation
* Session scoring
* Context eviction
* Tool-result compaction

Large roadmap JSON responses are compressed into summaries after initial use to reduce token consumption.

---

## Reliability

The system includes:

* Request validation
* Response validation
* Retry prompts
* Timeout protection
* Guardrails
* Deterministic fallback

These mechanisms allow successful completion even when the LLM produces invalid outputs.

---

## Observability

Each step records:

* tokens used
* included context
* evicted context
* tool calls
* tool arguments
* tool results

This creates a complete execution trace for debugging and evaluation.


## Hardest Tradeoff

The hardest tradeoff was balancing deterministic reliability against LLM autonomy.

A fully autonomous agent often repeated invalid tool sequences or skipped required retrieval steps. To improve reliability, the implementation forces retrieval tools (get_user_profile → get_roadmap → search_kb) before allowing the LLM to perform roadmap updates.

This reduces agent flexibility but significantly improves correctness, reproducibility, and evaluation stability.
---

# Results

Validation:

```text
npm run check
PASS
```

Tests:

```text
npm test
5/5 test files passed
6/6 tests passed
```

Example execution:

```text
Request:
Add MLOps to month 4 of my data science roadmap and save it.

Result:
Roadmap updated successfully.
MLOps added to month 4.
```

---

# Future Improvements

* Multi-user roadmap storage
* Persistent database integration
* Streaming responses
* Additional roadmap editing tools
* Multi-agent planning workflow
* Support for multiple LLM providers
* Web dashboard for roadmap visualization

---

# Author

Akash Varshney

