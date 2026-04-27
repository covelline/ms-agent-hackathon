import { z } from 'zod'

export const ServicePolicySchema = z.object({
  credential_ref: z.string().optional(),
  deny: z.array(z.string()).default([]),
  escalate: z.array(z.string()).default([]),
})

export const PolicyExpectedContextSchema = z.object({
  primary_location: z.string().optional(),
  work_hours: z.string().optional(),
  typical_devices: z.array(z.string()).optional(),
})

export const UserPolicySchema = z.object({
  subject: z.string().email(),
  display_name: z.string().optional(),
  expected_context: PolicyExpectedContextSchema.optional(),
  services: z.record(z.string(), ServicePolicySchema),
})

export const PolicyDefaultsSchema = z.object({
  decision_base: z.string().default('service_rbac'),
  decision_when_uncertain: z.enum(['allow', 'escalate', 'deny']).default('escalate'),
  context_gathering: z
    .object({
      enabled: z.boolean().default(true),
      sources: z.array(z.string()).default([]),
      max_steps: z.number().int().positive().default(5),
      timeout_seconds: z.number().positive().default(30),
    })
    .default({}),
  drift_detection: z.boolean().default(true),
  log_all_decisions: z.boolean().default(true),
})

export const PolicyDocumentSchema = z.object({
  version: z.string(),
  policies: z.array(UserPolicySchema),
  shared_definitions: z.record(z.string(), z.array(z.string())).optional(),
  defaults: PolicyDefaultsSchema.optional(),
})

export type ParsedPolicyDocument = z.infer<typeof PolicyDocumentSchema>
export type ParsedUserPolicy = z.infer<typeof UserPolicySchema>
export type ParsedServicePolicy = z.infer<typeof ServicePolicySchema>
