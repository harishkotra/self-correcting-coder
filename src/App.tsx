import React, { useState, useEffect, useRef } from 'react';
import { Play, Terminal, BrainCircuit, AlertCircle, CheckCircle2, RefreshCw, Settings, XCircle, ChevronRight, BookOpen, Save, Trash2, Sliders, MessageSquareCode, Sparkles } from 'lucide-react';

// --- Types ---
type Iteration = {
  id: string;
  type: 'thought' | 'code' | 'execution' | 'error' | 'reflection' | 'success';
  content: string;
  title?: string;
};

type OllamaParams = {
  temperature: number;
  top_p: number;
  top_k: number;
  num_predict: number;
  repeat_penalty: number;
};

const DEFAULT_INITIAL_PROMPT = `You are an autonomous self-correcting JavaScript coder.
Task: {{puzzle}}
Lessons Learned from past mistakes: {{lessons}}

Write a complete, runnable JavaScript script that solves the task.
CRITICAL: You MUST include test cases at the end of your script using console.log() or throw new Error() to verify it works.
Do not use DOM manipulation, only standard JS logic.

Return ONLY a JSON object with this exact structure:
{
  "thought_process": "Briefly explain how you will solve this",
  "code": "The raw javascript code here. No markdown formatting."
}`;

const DEFAULT_REFLECTION_PROMPT = `You are an autonomous self-correcting JavaScript coder.
You previously wrote this code:
{{lastCode}}

When executed, it threw this error:
{{lastError}}

Output before error:
{{lastOutput}}

Task: {{puzzle}}
Lessons Learned from past mistakes: {{lessons}}

Reflect on why it failed, formulate a generalized lesson to avoid this in the future, and provide the fixed code.
Return ONLY a JSON object with this exact structure:
{
  "reflection": "Why did the code fail?",
  "new_lesson": "A short, generalized rule to add to your memory bank to never make this mistake again. (Optional, leave empty if not needed)",
  "fixed_code": "The fully corrected raw javascript code. Include tests."
}`;

export default function App() {
  // --- State ---
  const [model, setModel] = useState('llama3');
  const [puzzle, setPuzzle] = useState('Write a function that calculates the 10th Fibonacci number and console.logs the result. Throw an error if the result is not 55.');
  const [lessons, setLessons] = useState<string[]>([]);
  const [history, setHistory] = useState<Iteration[]>([]);
  const [isWorking, setIsWorking] = useState(false);
  const [ollamaStatus, setOllamaStatus] = useState<'checking' | 'connected' | 'disconnected'>('checking');
  const [maxIterations, setMaxIterations] = useState(5);
  
  // Advanced Settings
  const [showSettings, setShowSettings] = useState(false);
  const [initialPrompt, setInitialPrompt] = useState(DEFAULT_INITIAL_PROMPT);
  const [reflectionPrompt, setReflectionPrompt] = useState(DEFAULT_REFLECTION_PROMPT);
  const [params, setParams] = useState<OllamaParams>({
    temperature: 0.7,
    top_p: 0.9,
    top_k: 40,
    num_predict: 1024,
    repeat_penalty: 1.1
  });

  const terminalEndRef = useRef<HTMLDivElement>(null);

  // --- Persistence ---
  useEffect(() => {
    const saved = localStorage.getItem('ollama-coder-state');
    if (saved) {
      try {
        const data = JSON.parse(saved);
        if (data.model) setModel(data.model);
        if (data.puzzle) setPuzzle(data.puzzle);
        if (data.lessons) setLessons(data.lessons);
        if (data.history) setHistory(data.history);
        if (data.maxIterations) setMaxIterations(data.maxIterations);
        if (data.initialPrompt) setInitialPrompt(data.initialPrompt);
        if (data.reflectionPrompt) setReflectionPrompt(data.reflectionPrompt);
        if (data.params) setParams(data.params);
      } catch (e) {
        console.error("Failed to load state from localStorage", e);
      }
    }
  }, []);

  useEffect(() => {
    const state = {
      model, puzzle, lessons, history, maxIterations, initialPrompt, reflectionPrompt, params
    };
    localStorage.setItem('ollama-coder-state', JSON.stringify(state));
  }, [model, puzzle, lessons, history, maxIterations, initialPrompt, reflectionPrompt, params]);

  // --- Ollama Logic ---
  useEffect(() => {
    checkOllama();
  }, [model]);

  const checkOllama = async () => {
    setOllamaStatus('checking');
    try {
      const res = await fetch('http://localhost:11434/api/tags');
      if (res.ok) {
        setOllamaStatus('connected');
      } else {
        setOllamaStatus('disconnected');
      }
    } catch (e) {
      setOllamaStatus('disconnected');
    }
  };

  const addHistory = (type: Iteration['type'], content: string, title?: string) => {
    setHistory(prev => [...prev, { id: Math.random().toString(36).substring(7), type, content, title }]);
  };

  const cleanCode = (rawCode: string) => {
    return rawCode.replace(/```javascript|```js|```/g, '').trim();
  };

  const executeCode = (code: string): { success: boolean; output: string; error?: string } => {
    let output: string[] = [];
    const originalLog = console.log;
    
    console.log = (...args) => {
      output.push(args.map(a => typeof a === 'object' ? JSON.stringify(a) : String(a)).join(' '));
    };

    try {
      const fn = new Function(`
        try {
          ${code}
        } catch(e) {
          throw e;
        }
      `);
      fn();
      console.log = originalLog;
      return { success: true, output: output.join('\n') };
    } catch (err: any) {
      console.log = originalLog;
      return { success: false, output: output.join('\n'), error: err.toString() };
    }
  };

  const callOllama = async (prompt: string) => {
    const res = await fetch('http://localhost:11434/api/generate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: model,
        prompt: prompt,
        stream: false,
        format: 'json',
        options: params
      })
    });

    if (!res.ok) throw new Error('Failed to communicate with Ollama');
    const data = await res.json();
    return JSON.parse(data.response);
  };

  const startAgent = async () => {
    if (!puzzle.trim()) return;
    
    setIsWorking(true);
    setHistory([]);
    addHistory('thought', 'Initializing agent...', 'System');

    let currentIteration = 0;
    let success = false;
    let lastCode = '';
    let lastError = '';
    let lastOutput = '';

    while (currentIteration < maxIterations && !success) {
      currentIteration++;
      addHistory('thought', `Starting iteration ${currentIteration}/${maxIterations}...`, 'Agent Loop');

      try {
        let aiResponse;
        const lessonsStr = lessons.length > 0 ? lessons.join(' | ') : 'None yet.';

        if (currentIteration === 1) {
          const prompt = initialPrompt
            .replace('{{puzzle}}', puzzle)
            .replace('{{lessons}}', lessonsStr);
          
          addHistory('thought', 'Generating initial code...', 'Ollama Request');
          aiResponse = await callOllama(prompt);
          
          if (aiResponse.thought_process) {
            addHistory('thought', aiResponse.thought_process, 'Agent Thought');
          }
        } else {
          const prompt = reflectionPrompt
            .replace('{{lastCode}}', lastCode)
            .replace('{{lastError}}', lastError)
            .replace('{{lastOutput}}', lastOutput)
            .replace('{{puzzle}}', puzzle)
            .replace('{{lessons}}', lessonsStr);

          addHistory('thought', 'Analyzing error and generating fix...', 'Ollama Request');
          aiResponse = await callOllama(prompt);

          if (aiResponse.reflection) {
            addHistory('reflection', aiResponse.reflection, 'Agent Reflection');
          }
          if (aiResponse.new_lesson && aiResponse.new_lesson.trim() !== '') {
            setLessons(prev => {
              if (!prev.includes(aiResponse.new_lesson)) {
                return [...prev, aiResponse.new_lesson];
              }
              return prev;
            });
            addHistory('thought', `Learned new lesson: ${aiResponse.new_lesson}`, 'Memory Updated');
          }
        }

        const rawCode = aiResponse.code || aiResponse.fixed_code;
        if (!rawCode) {
          throw new Error("AI did not return code in the expected JSON format.");
        }

        const executableCode = cleanCode(rawCode);
        lastCode = executableCode;
        addHistory('code', executableCode, `Generated Code (v${currentIteration})`);

        addHistory('thought', 'Executing code in sandbox...', 'Execution');
        const result = executeCode(executableCode);
        
        lastOutput = result.output;
        if (result.output) {
          addHistory('execution', result.output, 'Console Output');
        }

        if (result.success) {
          success = true;
          addHistory('success', 'Code executed successfully without throwing errors!', 'Task Complete');
        } else {
          lastError = result.error || 'Unknown Error';
          addHistory('error', lastError, 'Execution Failed');
        }

      } catch (err: any) {
        addHistory('error', err.toString(), 'System Error');
        lastError = err.toString();
      }
    }

    if (!success) {
      addHistory('error', `Agent failed to solve the puzzle after ${maxIterations} iterations.`, 'Task Failed');
    }

    setIsWorking(false);
  };

  const clearHistory = () => {
    if (confirm('Clear iteration history?')) {
      setHistory([]);
    }
  };

  const resetLessons = () => {
    if (confirm('Wipe the agent\'s memory bank?')) {
      setLessons([]);
    }
  };

  const resetPrompts = () => {
    if (confirm('Reset prompts to defaults?')) {
      setInitialPrompt(DEFAULT_INITIAL_PROMPT);
      setReflectionPrompt(DEFAULT_REFLECTION_PROMPT);
    }
  };

  return (
    <div className="min-h-screen bg-zinc-950 text-zinc-300 font-sans flex flex-col">
      {/* Header */}
      <header className="bg-zinc-900 border-b border-zinc-800 p-4 flex items-center justify-between sticky top-0 z-20">
        <div className="flex items-center gap-3">
          <BrainCircuit className="w-6 h-6 text-emerald-500" />
          <h1 className="text-xl font-bold text-zinc-100 tracking-tight">Self-Correcting Coder</h1>
        </div>
        
        <div className="flex items-center gap-4">
          <button 
            onClick={() => setShowSettings(!showSettings)}
            className={`p-2 rounded-lg transition-colors ${showSettings ? 'bg-emerald-500/20 text-emerald-500' : 'hover:bg-zinc-800 text-zinc-400'}`}
            title="Prompt & Parameter Tuning"
          >
            <Sliders className="w-5 h-5" />
          </button>

          <div className="flex items-center gap-2 bg-zinc-950 px-3 py-1.5 rounded-md border border-zinc-800">
            <Settings className="w-4 h-4 text-zinc-500" />
            <input 
              type="text" 
              value={model}
              onChange={(e) => setModel(e.target.value)}
              className="bg-transparent border-none outline-none text-sm text-zinc-300 w-24"
              placeholder="Model"
              disabled={isWorking}
            />
          </div>
          
          <div className="flex items-center gap-2 text-sm">
            {ollamaStatus === 'checking' && <RefreshCw className="w-4 h-4 animate-spin text-zinc-500" />}
            {ollamaStatus === 'connected' && <CheckCircle2 className="w-4 h-4 text-emerald-500" />}
            {ollamaStatus === 'disconnected' && <XCircle className="w-4 h-4 text-rose-500" />}
            <span className={
              ollamaStatus === 'connected' ? 'text-emerald-500' : 
              ollamaStatus === 'disconnected' ? 'text-rose-500' : 'text-zinc-500'
            }>
              {ollamaStatus === 'connected' ? 'Connected' : 
               ollamaStatus === 'disconnected' ? 'Disconnected' : 'Checking...'}
            </span>
          </div>
        </div>
      </header>

      {/* CORS Warning */}
      {ollamaStatus === 'disconnected' && (
        <div className="bg-rose-500/10 border-b border-rose-500/20 p-3 flex items-start gap-3 text-sm text-rose-200">
          <AlertCircle className="w-5 h-5 text-rose-500 shrink-0 mt-0.5" />
          <div>
            <p className="font-semibold text-rose-400">Cannot connect to local Ollama instance.</p>
            <p className="mt-1">Make sure Ollama is running and CORS is enabled:</p>
            <code className="block bg-rose-950/50 px-2 py-1 rounded mt-2 text-rose-300 border border-rose-500/20">
              OLLAMA_ORIGINS="*" ollama serve
            </code>
          </div>
        </div>
      )}

      {/* Main Content */}
      <main className="flex-1 flex overflow-hidden">
        
        {/* Left Panel: Inputs & Memory */}
        <div className="w-1/3 min-w-[400px] border-r border-zinc-800 flex flex-col bg-zinc-900/50">
          
          {/* Puzzle Input */}
          <div className="p-4 border-b border-zinc-800">
            <div className="flex items-center justify-between mb-2">
              <label className="text-xs font-medium text-zinc-400 uppercase tracking-wider">
                Programming Puzzle
              </label>
              <button 
                onClick={() => setPuzzle('')}
                className="text-zinc-600 hover:text-zinc-400 transition-colors"
                title="Clear Puzzle"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
            <textarea
              value={puzzle}
              onChange={(e) => setPuzzle(e.target.value)}
              disabled={isWorking}
              className="w-full h-28 bg-zinc-950 border border-zinc-800 rounded-lg p-3 text-sm text-zinc-200 focus:outline-none focus:border-emerald-500/50 focus:ring-1 focus:ring-emerald-500/50 resize-none disabled:opacity-50"
              placeholder="Describe a coding task..."
            />
            
            <div className="mt-4 flex items-center justify-between">
              <div className="flex items-center gap-2 text-xs text-zinc-500">
                <span>Iterations:</span>
                <input 
                  type="number" 
                  value={maxIterations}
                  onChange={(e) => setMaxIterations(Number(e.target.value))}
                  className="bg-zinc-950 border border-zinc-800 rounded px-2 py-1 w-14 outline-none"
                  min={1} max={10}
                  disabled={isWorking}
                />
              </div>
              
              <div className="flex gap-2">
                <button
                  onClick={clearHistory}
                  disabled={isWorking || history.length === 0}
                  className="p-2 text-zinc-500 hover:text-zinc-300 hover:bg-zinc-800 rounded-lg transition-colors disabled:opacity-30"
                  title="Clear Terminal History"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
                <button
                  onClick={startAgent}
                  disabled={isWorking || ollamaStatus !== 'connected' || !puzzle.trim()}
                  className="flex items-center gap-2 bg-emerald-600 hover:bg-emerald-500 text-white px-4 py-2 rounded-lg font-medium transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  {isWorking ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Play className="w-4 h-4" />}
                  {isWorking ? 'Working...' : 'Run Agent'}
                </button>
              </div>
            </div>
          </div>

          {/* Memory Bank */}
          <div className="flex-1 overflow-y-auto p-4 custom-scrollbar">
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center gap-2">
                <BookOpen className="w-4 h-4 text-amber-500" />
                <h2 className="text-sm font-medium text-zinc-400 uppercase tracking-wider">Memory Bank</h2>
              </div>
              <button 
                onClick={resetLessons}
                disabled={lessons.length === 0}
                className="text-zinc-600 hover:text-rose-500 transition-colors disabled:opacity-0"
                title="Wipe Memory"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
            
            {lessons.length === 0 ? (
              <div className="text-sm text-zinc-600 italic text-center mt-10 px-6">
                Agent memory is empty. It will learn from execution errors.
              </div>
            ) : (
              <ul className="space-y-3">
                {lessons.map((lesson, idx) => (
                  <li key={idx} className="bg-amber-500/5 border border-amber-500/10 rounded-lg p-3 text-sm text-amber-200/80 flex items-start gap-2 group">
                    <span className="text-amber-500/50 font-mono mt-0.5">{idx + 1}.</span>
                    <span className="flex-1">{lesson}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>

        {/* Right Panel: Terminal or Settings */}
        <div className="flex-1 bg-[#0D0D0D] flex flex-col relative overflow-hidden">
          
          {/* Terminal Header */}
          <div className="h-10 bg-zinc-900 border-b border-zinc-800 flex items-center justify-between px-4 shrink-0">
            <div className="flex items-center">
              <Terminal className="w-4 h-4 text-zinc-500 mr-2" />
              <span className="text-xs font-mono text-zinc-500">agent-logs.sh</span>
            </div>
            <div className="flex items-center gap-3">
              <div className="flex gap-1.5">
                <div className="w-2.5 h-2.5 rounded-full bg-zinc-800" />
                <div className="w-2.5 h-2.5 rounded-full bg-zinc-800" />
                <div className="w-2.5 h-2.5 rounded-full bg-zinc-800" />
              </div>
            </div>
          </div>

          {/* Settings Overlay */}
          {showSettings && (
            <div className="absolute inset-0 z-10 bg-zinc-950/95 backdrop-blur-sm p-8 overflow-y-auto animate-in fade-in duration-200">
              <div className="max-w-3xl mx-auto space-y-8">
                <div className="flex items-center justify-between border-b border-zinc-800 pb-4">
                  <div className="flex items-center gap-3">
                    <Sliders className="w-6 h-6 text-emerald-500" />
                    <h2 className="text-xl font-bold text-zinc-100">Prompt & Parameter Tuning</h2>
                  </div>
                  <button 
                    onClick={() => setShowSettings(false)}
                    className="text-zinc-500 hover:text-zinc-200 p-2"
                  >
                    <XCircle className="w-6 h-6" />
                  </button>
                </div>

                {/* Ollama Parameters */}
                <section>
                  <div className="flex items-center gap-2 mb-4">
                    <Sparkles className="w-4 h-4 text-emerald-500" />
                    <h3 className="text-sm font-semibold text-zinc-400 uppercase tracking-widest">Model Parameters</h3>
                  </div>
                  <div className="grid grid-cols-2 gap-6 bg-zinc-900/50 p-6 rounded-xl border border-zinc-800">
                    <div className="space-y-2">
                      <div className="flex justify-between text-xs">
                        <label className="text-zinc-400">Temperature</label>
                        <span className="text-emerald-500 font-mono">{params.temperature}</span>
                      </div>
                      <input 
                        type="range" min="0" max="2" step="0.1" 
                        value={params.temperature}
                        onChange={(e) => setParams({...params, temperature: parseFloat(e.target.value)})}
                        className="w-full h-1.5 bg-zinc-800 rounded-lg appearance-none cursor-pointer accent-emerald-500"
                      />
                    </div>
                    <div className="space-y-2">
                      <div className="flex justify-between text-xs">
                        <label className="text-zinc-400">Top P</label>
                        <span className="text-emerald-500 font-mono">{params.top_p}</span>
                      </div>
                      <input 
                        type="range" min="0" max="1" step="0.05" 
                        value={params.top_p}
                        onChange={(e) => setParams({...params, top_p: parseFloat(e.target.value)})}
                        className="w-full h-1.5 bg-zinc-800 rounded-lg appearance-none cursor-pointer accent-emerald-500"
                      />
                    </div>
                    <div className="space-y-2">
                      <label className="text-xs text-zinc-400 block">Max Tokens (num_predict)</label>
                      <input 
                        type="number" 
                        value={params.num_predict}
                        onChange={(e) => setParams({...params, num_predict: parseInt(e.target.value)})}
                        className="w-full bg-zinc-950 border border-zinc-800 rounded px-3 py-2 text-sm outline-none focus:border-emerald-500/50"
                      />
                    </div>
                    <div className="space-y-2">
                      <label className="text-xs text-zinc-400 block">Repeat Penalty</label>
                      <input 
                        type="number" step="0.1"
                        value={params.repeat_penalty}
                        onChange={(e) => setParams({...params, repeat_penalty: parseFloat(e.target.value)})}
                        className="w-full bg-zinc-950 border border-zinc-800 rounded px-3 py-2 text-sm outline-none focus:border-emerald-500/50"
                      />
                    </div>
                  </div>
                </section>

                {/* Prompts */}
                <section className="space-y-6">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <MessageSquareCode className="w-4 h-4 text-emerald-500" />
                      <h3 className="text-sm font-semibold text-zinc-400 uppercase tracking-widest">System Prompts</h3>
                    </div>
                    <button 
                      onClick={resetPrompts}
                      className="text-xs text-zinc-500 hover:text-emerald-500 transition-colors"
                    >
                      Reset to Defaults
                    </button>
                  </div>

                  <div className="space-y-4">
                    <div className="space-y-2">
                      <label className="text-xs text-zinc-500 font-mono">Initial Generation Prompt</label>
                      <p className="text-[10px] text-zinc-600 italic">Available variables: {'{{puzzle}}'}, {'{{lessons}}'}</p>
                      <textarea 
                        value={initialPrompt}
                        onChange={(e) => setInitialPrompt(e.target.value)}
                        className="w-full h-48 bg-zinc-900 border border-zinc-800 rounded-lg p-4 font-mono text-xs text-zinc-300 focus:outline-none focus:border-emerald-500/50"
                      />
                    </div>

                    <div className="space-y-2">
                      <label className="text-xs text-zinc-500 font-mono">Reflection & Fix Prompt</label>
                      <p className="text-[10px] text-zinc-600 italic">Available variables: {'{{puzzle}}'}, {'{{lessons}}'}, {'{{lastCode}}'}, {'{{lastError}}'}, {'{{lastOutput}}'}</p>
                      <textarea 
                        value={reflectionPrompt}
                        onChange={(e) => setReflectionPrompt(e.target.value)}
                        className="w-full h-48 bg-zinc-900 border border-zinc-800 rounded-lg p-4 font-mono text-xs text-zinc-300 focus:outline-none focus:border-emerald-500/50"
                      />
                    </div>
                  </div>
                </section>

                <div className="pt-4 border-t border-zinc-800 flex justify-end">
                  <button 
                    onClick={() => setShowSettings(false)}
                    className="bg-emerald-600 hover:bg-emerald-500 text-white px-8 py-2.5 rounded-xl font-bold transition-all shadow-lg shadow-emerald-900/20"
                  >
                    Save & Close Tuning
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* Terminal Logs */}
          <div className="flex-1 overflow-y-auto p-6 font-mono text-sm custom-scrollbar">
            {history.length === 0 ? (
              <div className="h-full flex flex-col items-center justify-center text-zinc-700">
                <div className="relative mb-6">
                  <BrainCircuit className="w-16 h-16 opacity-10" />
                  <div className="absolute inset-0 bg-emerald-500/5 blur-2xl rounded-full" />
                </div>
                <p className="text-zinc-500">Awaiting instructions...</p>
                <p className="text-[10px] mt-2 opacity-30">All progress is auto-saved to LocalStorage</p>
              </div>
            ) : (
              <div className="space-y-6 pb-10">
                {history.map((item) => (
                  <div key={item.id} className="animate-in fade-in slide-in-from-bottom-2 duration-300">
                    {item.title && (
                      <div className="flex items-center gap-2 mb-2 text-[10px] font-bold uppercase tracking-[0.2em] opacity-50">
                        <ChevronRight className="w-3 h-3" />
                        <span className={
                          item.type === 'error' ? 'text-rose-500' :
                          item.type === 'success' ? 'text-emerald-500' :
                          item.type === 'reflection' ? 'text-amber-500' :
                          item.type === 'code' ? 'text-blue-400' :
                          'text-zinc-400'
                        }>
                          {item.title}
                        </span>
                      </div>
                    )}
                    
                    <div className={`
                      rounded-lg p-4 overflow-x-auto whitespace-pre-wrap text-[13px] leading-relaxed
                      ${item.type === 'thought' ? 'text-zinc-500 border-l border-zinc-800 pl-6 py-1' : ''}
                      ${item.type === 'code' ? 'bg-zinc-900/50 text-blue-100 border border-zinc-800/50' : ''}
                      ${item.type === 'execution' ? 'bg-black/50 text-zinc-400 border border-zinc-900' : ''}
                      ${item.type === 'error' ? 'bg-rose-500/5 text-rose-400 border border-rose-500/10' : ''}
                      ${item.type === 'reflection' ? 'bg-amber-500/5 text-amber-200/80 border border-amber-500/10 italic' : ''}
                      ${item.type === 'success' ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 font-bold' : ''}
                    `}>
                      {item.content}
                    </div>
                  </div>
                ))}
                <div ref={terminalEndRef} />
              </div>
            )}
          </div>
        </div>

      </main>

      <style dangerouslySetInnerHTML={{ __html: `
        .custom-scrollbar::-webkit-scrollbar {
          width: 6px;
        }
        .custom-scrollbar::-webkit-scrollbar-track {
          background: transparent;
        }
        .custom-scrollbar::-webkit-scrollbar-thumb {
          background: #27272a;
          border-radius: 10px;
        }
        .custom-scrollbar::-webkit-scrollbar-thumb:hover {
          background: #3f3f46;
        }
      `}} />
    </div>
  );
}
