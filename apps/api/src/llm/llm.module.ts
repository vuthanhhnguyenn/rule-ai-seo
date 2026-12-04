import { Global, Module } from '@nestjs/common';
import { ENV, type Env } from '../config/env';
import { AiCallService, LLM_PROVIDER } from './ai-call.service';
import { LlmError, type LlmProvider } from './llm.type';
import { OpenAiCompatProvider } from './openai-compat.provider';
import { ProviderChain } from './provider-chain';
import { providersFromEnv } from './providers.config';

@Global()
@Module({
  providers: [
    {
      provide: LLM_PROVIDER,
      inject: [ENV],
      useFactory: (env: Env): LlmProvider => {
        // Without any AI key the API still starts; AI calls then fail closed with a clear error.
        try {
          return new ProviderChain(
            providersFromEnv(env).map((c) => new OpenAiCompatProvider(c)),
          );
        } catch (error) {
          const message =
            error instanceof Error ? error.message : String(error);
          return {
            generate: () => Promise.reject(new LlmError('HTTP', message)),
          };
        }
      },
    },
    AiCallService,
  ],
  exports: [AiCallService],
})
export class LlmModule {}
