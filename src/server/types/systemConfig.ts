export interface SystemConfig {
  aiModel: string;
  temperature: number;
  maxTokens: number;
  systemPrompt: string;
  rules: {
    bufferMinutes: string;
    startHour: string;
    endHour: string;
    budgetCapDaily: string;
    budgetAlertThreshold: string;
    contingencyPercent: string;
    citySpeedLimit: string;
    highwaySpeedLimit: string;
    passSpeedLimit: string;
    conflictChecks: Record<string, boolean>;
    optimizationPriorities: Record<string, boolean>;
  };
}
