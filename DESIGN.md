# Zyra Copilot – Design Document

## 1. Objective

The goal of Zyra Copilot is to allow users to modify learning roadmaps using natural language while ensuring that roadmap updates are performed safely, consistently, and within strict execution constraints.

The system must:

* Understand user requests
* Retrieve roadmap information
* Gather supporting knowledge
* Update roadmap content
* Produce an explainable execution trace
* Operate within token budgets
* Recover gracefully from model failures

The final solution is implemented as a tool-using AI agent built around a controlled execution loop.

---

# 2. High-Level Architecture

```text
User Request
     │
     ▼
API Route
     │
     ▼
Request Validation (Zod)
     │
     ▼
Agent Loop
     │
     ├── Context Builder
     │
     ├── LLM (Groq)
     │
     ├── Tool Dispatcher
     │
     └── Step Recorder
     │
     ▼
Run Report
```



The API receives a user request and validates it using Zod schemas.

The validated request is passed into the agent loop, which manages reasoning, tool execution, context construction, retries, and fallback handling.

All actions performed by the agent are recorded in a structured run report.

## Architecture Diagram

![Roadmap Copilot Agent Architecture](agent_architecture_flow.svg)

---

# 3. Design Decisions

## Decision 1: Controlled Agent Loop

### Choice

A custom execution loop was implemented instead of allowing the LLM to manage the entire workflow.

### Why

Pure LLM-driven agents frequently:

* Skip required tools
* Repeat unnecessary tool calls
* Lose track of state
* Produce inconsistent trajectories

A controlled loop guarantees predictable execution.

### Outcome

The agent always follows the required workflow while still using the LLM for reasoning.

---

## Decision 2: Forced Tool Sequence

### Choice

The following tools are automatically executed before free-form reasoning:

```text
get_user_profile
→ get_roadmap
→ search_kb
```

### Why

The assignment requires a specific trajectory.

Allowing the LLM to decide tool order can result in:

* Missing roadmap retrieval
* Premature updates
* Invalid execution traces

### Outcome

Every run follows the required trajectory regardless of model behavior.

---

## Decision 3: Context Budget Management

### Choice

A dedicated context builder was implemented.

Session history is scored and low-value turns are evicted when token limits are approached.

### Why

Context windows are limited.

Keeping every historical message eventually causes:

* Increased cost
* Slower execution
* Context overflow

### Outcome

The system remains efficient while preserving important information.

---

## Decision 4: Context Relevance Scoring

### Choice

Historical messages are assigned relevance scores.

High-value messages:

* roadmap discussions
* updates
* saving actions
* MLOps topics

Low-value messages:

* unrelated technical discussions
* old exploratory conversations

### Why

Not all previous messages contribute equally to the current task.

### Outcome

More useful context is preserved under budget constraints.

---

## Decision 5: Tool Result Compaction

### Choice

Large roadmap JSON responses are compacted after initial use.

Example:

```text
Full roadmap JSON
↓
Roadmap summary
```

### Why

Roadmaps consume a significant portion of the context window.

Repeatedly sending the entire roadmap wastes tokens.

### Outcome

Lower token consumption and better scalability.

---

## Decision 6: Structured Tool Dispatcher

### Choice

All tools are executed through a centralized dispatcher.

### Why

Direct tool invocation inside the agent loop creates tight coupling.

A dispatcher:

* isolates tool logic
* simplifies extension
* improves maintainability

### Outcome

New tools can be added without modifying core agent logic.

---

## Decision 7: Schema Validation

### Choice

All requests and responses are validated using Zod.

### Why

LLM systems frequently produce malformed outputs.

Runtime validation ensures:

* predictable interfaces
* safer execution
* easier debugging

### Outcome

Strong contract enforcement between system components.

---

## Decision 8: Retry Mechanism

### Choice

The agent retries when:

* tool arguments are malformed
* model output is invalid
* tool calls cannot be parsed

A retry-specific system prompt is used during recovery.

### Why

LLMs occasionally generate incorrect tool formats.

Immediately failing would reduce robustness.

### Outcome

The system successfully recovers from transient model errors.

---

## Decision 9: Deterministic Fallback

### Choice

A fallback execution path was implemented.

### Why

Model failures can occur because of:

* API failures
* timeouts
* invalid responses

The system should still complete the task whenever possible.

### Outcome

The agent remains functional even when the LLM fails.

---

## Decision 10: Guardrails for Roadmap Updates

### Choice

Roadmap updates are validated before execution.

### Why

Users or models may attempt:

* invalid month updates
* incomplete updates
* unsafe modifications

### Outcome

Only valid roadmap changes are accepted.

---

## Decision 11: Dual Timeout Strategy

### Choice

Two timeout layers are used.

#### Model Timeout

```text
30 seconds
```

#### Agent Timeout

```text
60 seconds
```

### Why

Long-running operations can block the system.

Timeouts ensure resources are released and failures are handled gracefully.

### Outcome

Predictable execution behavior.

---

# 4. Tradeoffs

## Determinism vs Flexibility

The system intentionally favors deterministic execution over maximum agent autonomy.

Advantage:

* predictable behavior
* assignment compliance
* easier debugging

Disadvantage:

* less freedom for the model to explore alternative plans

This tradeoff was accepted because reliability is more important than creativity for roadmap modification tasks.

---

## Traceability vs Simplicity

Every step is recorded in the run report.

Advantage:

* complete observability
* easier evaluation
* reproducible execution

Disadvantage:

* larger response payloads

This tradeoff was accepted because explainability is a core project requirement.

---

# 5. Reliability Features

The system includes multiple reliability mechanisms:

* Request validation
* Response validation
* Context management
* Context compaction
* Tool-call validation
* Retry handling
* Guardrail enforcement
* Timeout handling
* Deterministic fallback

These mechanisms ensure that the agent continues operating correctly even when the model produces unexpected outputs.

---

# 6. Testing Strategy

The implementation includes automated tests covering:

* context budget management
* guardrail behavior
* timeout handling
* fallback execution
* schema validation

All tests pass successfully.

```text
Test Files: 5 Passed
Tests: 6 Passed
```

---

# 7. Final Outcome

The final system successfully delivers:

* multi-step agent execution
* controlled tool usage
* token-aware context management
* roadmap update functionality
* execution trace generation
* robust error recovery
* deterministic fallback behavior

The resulting architecture is reliable, explainable, modular, and easy to extend with additional tools or roadmap operations in the future.
