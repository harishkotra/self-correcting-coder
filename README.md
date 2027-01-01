# 🧠 Ollama Self-Correcting Coder

An autonomous AI agent that writes code, executes it in a sandbox, and **learns from its own mistakes** using local Ollama models.

## 🚀 Overview

The **Self-Correcting Coder** is an experimental AI agent designed to showcase the power of **In-Context Learning (ICL)** and **Recursive Reflection**. Instead of just generating code once, this agent enters a loop:
1. **Generate**: Writes JavaScript based on a prompt.
2. **Execute**: Runs the code in a browser-based sandbox.
3. **Reflect**: If an error occurs, it analyzes the stack trace and console output.
4. **Learn**: Formulates a "Lesson Learned" to update its persistent memory bank.
5. **Iterate**: Retries the task with the new knowledge until it succeeds.

## 🛠️ Tech Stack

- **Frontend**: React 19, TypeScript, Tailwind CSS
- **Animations**: Motion (framer-motion)
- **Icons**: Lucide React
- **LLM Engine**: [Ollama](https://ollama.com/) (Local Inference)
- **Sandbox**: JavaScript `Function` constructor with console interception

## 🏗️ Architecture

```mermaid
graph TD
    User[User Input: Puzzle] --> Agent[Agent Loop]
    Agent --> Prompt[Prompt Constructor]
    Prompt --> Ollama[Local Ollama API]
    Ollama --> Code[Generated JS Code]
    Code --> Sandbox[JS Execution Sandbox]
    Sandbox -- Success --> UI[Final Result]
    Sandbox -- Error --> Reflection[Reflection Engine]
    Reflection --> Memory[Memory Bank: Lessons Learned]
    Memory --> Prompt
```

## 📦 Installation & Setup

1. **Install Ollama**: Download from [ollama.com](https://ollama.com/).
2. **Enable CORS**: This is required for the web app to talk to your local Ollama instance.
   ```bash
   OLLAMA_ORIGINS="*" ollama serve
   ```
3. **Pull a Model**:
   ```bash
   ollama pull llama3
   ```
4. **Clone & Run**:
   ```bash
   npm install
   npm run dev
   ```

## 🧠 The Self-Correction Loop

The core logic resides in the `startAgent` loop. It captures errors and feeds them back into the next prompt:

```typescript
const executeCode = (code: string) => {
  try {
    const fn = new Function(code);
    fn();
    return { success: true };
  } catch (err) {
    return { success: false, error: err.toString() };
  }
};
```

## 🤝 Contributing

We love contributions! Here are some features you could add:
- [ ] **Multi-file support**: Allow the agent to manage multiple "files" in memory.
- [ ] **Web Search**: Integrate a search tool for the agent to look up documentation.
- [ ] **Python Support**: Use a Pyodide-based sandbox to run Python in the browser.
- [ ] **Export to GitHub**: Automatically create a Gist or Repo when the agent succeeds.

## License

MITNC-1.1: MIT-style terms plus a No Capture clause.

Use, copy, modify, merge, publish, distribute and sell this freely, commercial use included.

It is not OSI open source. A lab that trains on public knowledge and then restricts public
research, or VIP-gates frontier models to a hand-picked few, is excluded from the license
until that conduct has been cured publicly for 30 consecutive days.

See [LICENSE](LICENSE) for the full text.
