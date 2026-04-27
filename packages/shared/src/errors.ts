export class DataGatewayError extends Error {
  constructor(message: string, public readonly code: string) {
    super(message)
    this.name = 'DataGatewayError'
  }
}

export class PolicyViolationError extends DataGatewayError {
  constructor(message: string) {
    super(message, 'POLICY_VIOLATION')
    this.name = 'PolicyViolationError'
  }
}

export class AuthenticationError extends DataGatewayError {
  constructor(message: string = 'Unauthorized') {
    super(message, 'UNAUTHORIZED')
    this.name = 'AuthenticationError'
  }
}

export class ValidationError extends DataGatewayError {
  constructor(message: string) {
    super(message, 'VALIDATION_ERROR')
    this.name = 'ValidationError'
  }
}

export class EscalationError extends DataGatewayError {
  constructor(message: string) {
    super(message, 'ESCALATION_ERROR')
    this.name = 'EscalationError'
  }
}
