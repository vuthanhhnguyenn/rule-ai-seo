import { Global, Module } from '@nestjs/common';
import { ENV, type Env } from '../config/env';
import { AiCallService, LLM_PROVIDER } from './ai-call.service';
import { OpenAiCompatProvider } from './openai-compat.provider';
import { ProviderChain } from './provider-chain';
import { providersFromEnv } from './providers.config';

@Global()
@Module({
  providers: [
    {
      provide: LLM_PROVIDER,
      inject: [ENV],
      useFactory: (env: Env) =>
        new ProviderChain(
          providersFromEnv(env).map((c) => new OpenAiCompatProvider(c)),
        ),
    },
    AiCallService,
  ],
  exports: [AiCallService],
})
export class LlmModule {}
