import type { AIProviderConfig, AIProviderType } from './AIProviderSettings';

export type { AIProviderType };

export interface AIChatMessage {
  role: 'system' | 'user' | 'assistant' | 'tool';
  content: string;
  tool_call_id?: string;
}

export interface AICompletionRequest {
  messages: AIChatMessage[];
  tools?: any[];
  tool_choice?: any;
  temperature?: number;
  max_tokens?: number;
}

function endpoint(baseUrl: string) {
  const normalized = baseUrl.replace(/\/+$/, '');
  return normalized.endsWith('/chat/completions') ? normalized : `${normalized}/chat/completions`;
}

class OpenAICompatibleProvider {
  constructor(private config: AIProviderConfig) {}

  async complete(request: AICompletionRequest) {
    if (!this.config.baseUrl) throw new Error('AI provider base URL is not configured.');
    if (!this.config.model) throw new Error('AI provider model is not configured.');

    const response = await fetch(endpoint(this.config.baseUrl), {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(this.config.apiKey ? { Authorization: `Bearer ${this.config.apiKey}` } : {}),
        ...this.config.customHeaders
      },
      body: JSON.stringify({ model: this.config.model, ...request })
    });

    const body = await response.json().catch(() => ({}));
    if (!response.ok) {
      throw new Error(body?.error?.message || body?.message || `AI provider returned HTTP ${response.status}.`);
    }
    return body;
  }

  async validateConfig(): Promise<{ valid: boolean; error?: string }> {
    try {
      await this.complete({ messages: [{ role: 'user', content: 'Reply with OK.' }], max_tokens: 4, temperature: 0 });
      return { valid: true };
    } catch (error: any) {
      return { valid: false, error: error?.message || String(error) };
    }
  }
}

export const AIProviderFactory = {
  async create(config: AIProviderConfig) {
    if (config.toolFormat === 'anthropic') {
      throw new Error('The fallback AI integration currently supports OpenAI-compatible endpoints only.');
    }
    return new OpenAICompatibleProvider(config);
  }
};
