export type AIProviderType = 'openrouter' | 'custom';

export interface AIProviderConfig {
  apiKey?: string;
  baseUrl: string;
  model: string;
  toolFormat: 'openai' | 'anthropic';
  customHeaders: Record<string, string>;
  verified?: boolean;
}

interface AIProviderSettings {
  selectedProvider: AIProviderType;
  providers: Record<AIProviderType, AIProviderConfig>;
}

const STORAGE_KEY = 'xgenia.aiProviderSettings.v1';

const defaults: AIProviderSettings = {
  selectedProvider: 'openrouter',
  providers: {
    openrouter: {
      apiKey: '',
      baseUrl: 'https://openrouter.ai/api/v1',
      model: 'openai/gpt-4.1-mini',
      toolFormat: 'openai',
      customHeaders: {},
      verified: false
    },
    custom: {
      apiKey: '',
      baseUrl: '',
      model: '',
      toolFormat: 'openai',
      customHeaders: {},
      verified: false
    }
  }
};

function cloneDefaults(): AIProviderSettings {
  return JSON.parse(JSON.stringify(defaults));
}

function load(): AIProviderSettings {
  const fallback = cloneDefaults();
  try {
    const stored = JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}');
    const selectedProvider = stored.selectedProvider === 'custom' ? 'custom' : 'openrouter';
    return {
      selectedProvider,
      providers: {
        openrouter: { ...fallback.providers.openrouter, ...(stored.providers?.openrouter || {}) },
        custom: { ...fallback.providers.custom, ...(stored.providers?.custom || {}) }
      }
    };
  } catch {
    return fallback;
  }
}

function save(settings: AIProviderSettings) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
}

export const AIProviderSettingsManager = {
  migrateLegacySettings() {
    if (localStorage.getItem(STORAGE_KEY)) return;
    const legacyKey = localStorage.getItem('openrouter_api_key') || localStorage.getItem('openrouterApiKey');
    if (!legacyKey) return;
    const settings = cloneDefaults();
    settings.providers.openrouter.apiKey = legacyKey;
    save(settings);
  },

  getSettings: load,
  saveSettings: save,

  getSelectedProvider(): AIProviderType {
    return load().selectedProvider;
  },

  setSelectedProvider(provider: AIProviderType) {
    const settings = load();
    settings.selectedProvider = provider;
    save(settings);
  },

  getProviderSettings(provider: AIProviderType): AIProviderConfig {
    return load().providers[provider];
  },

  getActiveProviderConfig(): AIProviderConfig {
    const settings = load();
    return settings.providers[settings.selectedProvider];
  },

  updateProviderSettings(provider: AIProviderType, update: Partial<AIProviderConfig>) {
    const settings = load();
    settings.providers[provider] = { ...settings.providers[provider], ...update };
    save(settings);
  },

  setProviderApiKey(provider: AIProviderType, apiKey: string) {
    this.updateProviderSettings(provider, { apiKey, verified: false });
  },

  setProviderModel(provider: AIProviderType, model: string) {
    this.updateProviderSettings(provider, { model });
  },

  setProviderVerified(provider: AIProviderType, verified: boolean) {
    this.updateProviderSettings(provider, { verified });
  },

  getAvailableModels(provider: AIProviderType) {
    if (provider !== 'openrouter') return [];
    return [
      { value: 'openai/gpt-4.1-mini', label: 'GPT-4.1 mini' },
      { value: 'openai/gpt-4.1', label: 'GPT-4.1' },
      { value: 'anthropic/claude-sonnet-4', label: 'Claude Sonnet 4' },
      { value: 'google/gemini-2.5-pro', label: 'Gemini 2.5 Pro' }
    ];
  }
};
