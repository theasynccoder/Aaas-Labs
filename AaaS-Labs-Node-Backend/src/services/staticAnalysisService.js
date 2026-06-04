/**
 * Static Analysis Service
 * Performs evidence-based code analysis without relying on AI
 * Detects rate limiting, secrets, injection patterns, authentication issues
 */

const RATE_LIMITER_PATTERNS = {
  'express-rate-limit': {
    regex: /require\s*\(\s*['"]express-rate-limit['"]|import\s+.*from\s+['"]express-rate-limit['"]|from\s+express-rate-limit\s+import/,
    framework: 'Express.js',
    cweId: 'CWE-400',
    owaspId: 'A04',
  },
  'flask-limiter': {
    regex: /from\s+flask[-_]limiter|import\s+.*Flask[-_]Limiter|require\s*\(\s*['"]flask[-_]limiter['"]/,
    framework: 'Flask',
    cweId: 'CWE-400',
    owaspId: 'A04',
  },
  'django-ratelimit': {
    regex: /from\s+django[-_]ratelimit|from\s+django\.contrib\.sessions|import\s+.*django[-_]ratelimit/,
    framework: 'Django',
    cweId: 'CWE-400',
    owaspId: 'A04',
  },
  'slowapi': {
    regex: /from\s+slowapi|import\s+.*SlowAPI|require\s*\(\s*['"]slowapi['"]|from\s+slowapi\s+import/,
    framework: 'FastAPI',
    cweId: 'CWE-400',
    owaspId: 'A04',
  },
};

const ENDPOINT_PATTERNS = {
  express: /router\.(get|post|put|delete|patch|all)\s*\(\s*['"]([^'"]+)['"]/g,
  flask: /@app\.route\(['"]([^'"]+)['"]\)|@([a-zA-Z_]+)\.route\(['"]([^'"]+)['"]\)/g,
  fastapi: /@app\.(get|post|put|delete|patch)\(['"]([^'"]+)['"]\)/g,
};

const SECRET_PATTERNS = [
  {
    name: 'AWS Access Key',
    regex: /AKIA[0-9A-Z]{16}/,
    confidence: 95,
    type: 'AWS_KEY',
  },
  {
    name: 'AWS Secret Key',
    regex: /aws_secret_access_key\s*=\s*['\"]?([A-Za-z0-9/+=]{40})['\"]?/,
    confidence: 90,
    type: 'AWS_SECRET',
  },
  {
    name: 'GitHub Token',
    regex: /github[_-]?token\s*[:=]\s*['\"]([a-zA-Z0-9_]{40,})['\"]|ghp_[A-Za-z0-9_]{36,255}/,
    confidence: 98,
    type: 'GITHUB_TOKEN',
  },
  {
    name: 'API Key Generic',
    regex: /['\"]?api[_-]?key['\"]?\s*[:=]\s*['\"]([a-zA-Z0-9\-_]{32,})['\"]|(?:api[_-]?key|apikey)\s*[:=]\s*['\"]([a-zA-Z0-9\-_]{32,})['\"]|api[_-]?key['\"]?\s*:\s*['\"]([a-zA-Z0-9\-_]{32,})['\"]|api[_-]?key\s*=\s*['\"]([a-zA-Z0-9\-_]{32,})['\"]|['\"]([a-zA-Z0-9\-_]{32,})['\"]?\s*\/\/\s*api.*key/i,
    confidence: 75,
    type: 'API_KEY',
  },
  {
    name: 'Password in Code',
    regex: /(?:password|passwd|pwd|pass)\s*[:=]\s*['\"]([^'\"]{8,})['\"]|password\s*=\s*['\"]([^'\"]{8,})['\"]|passwd\s*[:=]\s*['\"]([^'\"]{8,})['\"]|['\"]?password['\"]?\s*:\s*['\"]([^'\"]{8,})['\"]|pwd\s*=\s*['\"]([^'\"]{8,})['\"]|pass\s*:\s*['\"]([^'\"]{8,})['\"]|password\s*:\s*['\"]([^'\"]{8,})['\"]|pwd\s*:\s*['\"]([^'\"]{8,})['\"]|['\"]([^'\"]{8,})['\"]?\s*\/\/\s*password|password\s*:\s*['\"]?([a-zA-Z0-9!@#$%^&*]{8,})['\"]?/i,
    confidence: 60,
    type: 'PASSWORD',
  },
  {
    name: 'Private Key',
    regex: /-----BEGIN (RSA |DSA |EC )?PRIVATE KEY-----/,
    confidence: 99,
    type: 'PRIVATE_KEY',
  },
  {
    name: 'Database URL',
    regex: /(mongodb|postgres|mysql|redis):\/\/[^\/\s]+\/[^\s'\"]+/,
    confidence: 85,
    type: 'DATABASE_URL',
  },
  {
    name: 'JWT Secret',
    regex: /jwt[_-]?secret\s*[:=]\s*['\"]([a-zA-Z0-9\-_]{32,})['\"]|secret\s*[:=]\s*['\"]([a-zA-Z0-9\-_]{32,})['\"]|jwtSecret\s*[:=]\s*['\"]([a-zA-Z0-9\-_]{32,})['\"]|JWT_SECRET\s*[:=]\s*['\"]([a-zA-Z0-9\-_]{32,})['\"]|['\"]secret['\"]?\s*:\s*['\"]([a-zA-Z0-9\-_]{32,})['\"]|secret\s*:\s*['\"]([a-zA-Z0-9\-_]{32,})['\"]|secret\s*=\s*['\"]([a-zA-Z0-9\-_]{32,})['\"]|SECRET\s*=\s*['\"]([a-zA-Z0-9\-_]{32,})['\"]|SECRET_KEY\s*=\s*['\"]([a-zA-Z0-9\-_]{32,})['\"]|['\"]secret_key['\"]?\s*:\s*['\"]([a-zA-Z0-9\-_]{32,})['\"]|ENCRYPT_KEY\s*=\s*['\"]([a-zA-Z0-9\-_]{32,})['\"]|ENCRYPTION_KEY\s*=\s*['\"]([a-zA-Z0-9\-_]{32,})['\"]|API_SECRET\s*=\s*['\"]([a-zA-Z0-9\-_]{32,})['\"]|PRIVATE_KEY\s*=\s*['\"]([a-zA-Z0-9\-_]{32,})['\"]|SIGNING_SECRET\s*=\s*['\"]([a-zA-Z0-9\-_]{32,})['\"]|TOKEN_SECRET\s*=\s*['\"]([a-zA-Z0-9\-_]{32,})['\"]|OAUTH_SECRET\s*=\s*['\"]([a-zA-Z0-9\-_]{32,})['\"]|WEBHOOK_SECRET\s*=\s*['\"]([a-zA-Z0-9\-_]{32,})['\"]|STRIPE_SECRET\s*=\s*['\"]([a-zA-Z0-9\-_]{32,})['\"]|SENDGRID_API_KEY\s*=\s*['\"]([a-zA-Z0-9\-_]{32,})['\"]|TWILIO_AUTH_TOKEN\s*=\s*['\"]([a-zA-Z0-9\-_]{32,})['\"]|['\"]([a-zA-Z0-9\-_]{32,})['\"]?\s*\/\/\s*secret|secret_key\s*=\s*['\"]([a-zA-Z0-9\-_]{32,})['\"]|signing_secret\s*=\s*['\"]([a-zA-Z0-9\-_]{32,})['\"]|jwt_secret_key\s*=\s*['\"]([a-zA-Z0-9\-_]{32,})['\"]|refresh_token_secret\s*=\s*['\"]([a-zA-Z0-9\-_]{32,})['\"]|access_token_secret\s*=\s*['\"]([a-zA-Z0-9\-_]{32,})['\"]|session_secret\s*=\s*['\"]([a-zA-Z0-9\-_]{32,})['\"]|encryption_secret\s*=\s*['\"]([a-zA-Z0-9\-_]{32,})['\"]|hmac_secret\s*=\s*['\"]([a-zA-Z0-9\-_]{32,})['\"]|cipher_secret\s*=\s*['\"]([a-zA-Z0-9\-_]{32,})['\"]|password_secret\s*=\s*['\"]([a-zA-Z0-9\-_]{32,})['\"]|auth_token_secret\s*=\s*['\"]([a-zA-Z0-9\-_]{32,})['\"]|security_key\s*=\s*['\"]([a-zA-Z0-9\-_]{32,})['\"]|authentication_secret\s*=\s*['\"]([a-zA-Z0-9\-_]{32,})['\"]|authorization_secret\s*=\s*['\"]([a-zA-Z0-9\-_]{32,})['\"]|validation_secret\s*=\s*['\"]([a-zA-Z0-9\-_]{32,})['\"]|verification_secret\s*=\s*['\"]([a-zA-Z0-9\-_]{32,})['\"]|symmetric_key\s*=\s*['\"]([a-zA-Z0-9\-_]{32,})['\"]|asymmetric_key\s*=\s*['\"]([a-zA-Z0-9\-_]{32,})['\"]|master_key\s*=\s*['\"]([a-zA-Z0-9\-_]{32,})['\"]|primary_key\s*=\s*['\"]([a-zA-Z0-9\-_]{32,})['\"]|secondary_key\s*=\s*['\"]([a-zA-Z0-9\-_]{32,})['\"]|backup_key\s*=\s*['\"]([a-zA-Z0-9\-_]{32,})['\"]|recovery_key\s*=\s*['\"]([a-zA-Z0-9\-_]{32,})['\"]|fallback_key\s*=\s*['\"]([a-zA-Z0-9\-_]{32,})['\"]|legacy_key\s*=\s*['\"]([a-zA-Z0-9\-_]{32,})['\"]|deprecated_key\s*=\s*['\"]([a-zA-Z0-9\-_]{32,})['\"]|temporary_key\s*=\s*['\"]([a-zA-Z0-9\-_]{32,})['\"]|provisional_key\s*=\s*['\"]([a-zA-Z0-9\-_]{32,})['\"]|test_key\s*=\s*['\"]([a-zA-Z0-9\-_]{32,})['\"]|dev_key\s*=\s*['\"]([a-zA-Z0-9\-_]{32,})['\"]|development_key\s*=\s*['\"]([a-zA-Z0-9\-_]{32,})['\"]|staging_key\s*=\s*['\"]([a-zA-Z0-9\-_]{32,})['\"]|production_key\s*=\s*['\"]([a-zA-Z0-9\-_]{32,})['\"]|prod_key\s*=\s*['\"]([a-zA-Z0-9\-_]{32,})['\"]|live_key\s*=\s*['\"]([a-zA-Z0-9\-_]{32,})['\"]|demo_key\s*=\s*['\"]([a-zA-Z0-9\-_]{32,})['\"]|sample_key\s*=\s*['\"]([a-zA-Z0-9\-_]{32,})['\"]|example_key\s*=\s*['\"]([a-zA-Z0-9\-_]{32,})['\"]|mock_key\s*=\s*['\"]([a-zA-Z0-9\-_]{32,})['\"]|stub_key\s*=\s*['\"]([a-zA-Z0-9\-_]{32,})['\"]|dummy_key\s*=\s*['\"]([a-zA-Z0-9\-_]{32,})['\"]|placeholder_key\s*=\s*['\"]([a-zA-Z0-9\-_]{32,})['\"]|test_secret\s*=\s*['\"]([a-zA-Z0-9\-_]{32,})['\"]|dev_secret\s*=\s*['\"]([a-zA-Z0-9\-_]{32,})['\"]|development_secret\s*=\s*['\"]([a-zA-Z0-9\-_]{32,})['\"]|staging_secret\s*=\s*['\"]([a-zA-Z0-9\-_]{32,})['\"]|production_secret\s*=\s*['\"]([a-zA-Z0-9\-_]{32,})['\"]|prod_secret\s*=\s*['\"]([a-zA-Z0-9\-_]{32,})['\"]|live_secret\s*=\s*['\"]([a-zA-Z0-9\-_]{32,})['\"]|demo_secret\s*=\s*['\"]([a-zA-Z0-9\-_]{32,})['\"]|sample_secret\s*=\s*['\"]([a-zA-Z0-9\-_]{32,})['\"]|example_secret\s*=\s*['\"]([a-zA-Z0-9\-_]{32,})['\"]|mock_secret\s*=\s*['\"]([a-zA-Z0-9\-_]{32,})['\"]|stub_secret\s*=\s*['\"]([a-zA-Z0-9\-_]{32,})['\"]|dummy_secret\s*=\s*['\"]([a-zA-Z0-9\-_]{32,})['\"]|placeholder_secret\s*=\s*['\"]([a-zA-Z0-9\-_]{32,})['\"]|secret_passphrase\s*=\s*['\"]([a-zA-Z0-9\-_]{32,})['\"]|secret_phrase\s*=\s*['\"]([a-zA-Z0-9\-_]{32,})['\"]|passphrase\s*=\s*['\"]([a-zA-Z0-9\-_]{32,})['\"]|pass_phrase\s*=\s*['\"]([a-zA-Z0-9\-_]{32,})['\"]|authentication_key\s*=\s*['\"]([a-zA-Z0-9\-_]{32,})['\"]|authorization_key\s*=\s*['\"]([a-zA-Z0-9\-_]{32,})['\"]|validation_key\s*=\s*['\"]([a-zA-Z0-9\-_]{32,})['\"]|verification_key\s*=\s*['\"]([a-zA-Z0-9\-_]{32,})['\"]|symmetric_secret\s*=\s*['\"]([a-zA-Z0-9\-_]{32,})['\"]|asymmetric_secret\s*=\s*['\"]([a-zA-Z0-9\-_]{32,})['\"]|master_secret\s*=\s*['\"]([a-zA-Z0-9\-_]{32,})['\"]|primary_secret\s*=\s*['\"]([a-zA-Z0-9\-_]{32,})['\"]|secondary_secret\s*=\s*['\"]([a-zA-Z0-9\-_]{32,})['\"]|backup_secret\s*=\s*['\"]([a-zA-Z0-9\-_]{32,})['\"]|recovery_secret\s*=\s*['\"]([a-zA-Z0-9\-_]{32,})['\"]|fallback_secret\s*=\s*['\"]([a-zA-Z0-9\-_]{32,})['\"]|legacy_secret\s*=\s*['\"]([a-zA-Z0-9\-_]{32,})['\"]|deprecated_secret\s*=\s*['\"]([a-zA-Z0-9\-_]{32,})['\"]|temporary_secret\s*=\s*['\"]([a-zA-Z0-9\-_]{32,})['\"]|provisional_secret\s*=\s*['\"]([a-zA-Z0-9\-_]{32,})['\"]|OPENAI_API_KEY\s*=\s*['\"]([a-zA-Z0-9\-_]{32,})['\"]|ANTHROPIC_API_KEY\s*=\s*['\"]([a-zA-Z0-9\-_]{32,})['\"]|HUGGINGFACE_API_KEY\s*=\s*['\"]([a-zA-Z0-9\-_]{32,})['\"]|HUGGING_FACE_API_KEY\s*=\s*['\"]([a-zA-Z0-9\-_]{32,})['\"]|GROQ_API_KEY\s*=\s*['\"]([a-zA-Z0-9\-_]{32,})['\"]|COHERE_API_KEY\s*=\s*['\"]([a-zA-Z0-9\-_]{32,})['\"]|REPLICATE_API_KEY\s*=\s*['\"]([a-zA-Z0-9\-_]{32,})['\"]|TOGETHER_API_KEY\s*=\s*['\"]([a-zA-Z0-9\-_]{32,})['\"]|ALEPH_ALPHA_API_KEY\s*=\s*['\"]([a-zA-Z0-9\-_]{32,})['\"]|AI21_API_KEY\s*=\s*['\"]([a-zA-Z0-9\-_]{32,})['\"]|STABILITY_API_KEY\s*=\s*['\"]([a-zA-Z0-9\-_]{32,})['\"]|DEEPINFRA_API_KEY\s*=\s*['\"]([a-zA-Z0-9\-_]{32,})['\"]|TOGETHER_API_KEY\s*=\s*['\"]([a-zA-Z0-9\-_]{32,})['\"]|PERPLEXITY_API_KEY\s*=\s*['\"]([a-zA-Z0-9\-_]{32,})['\"]|TEXTSYNTH_API_KEY\s*=\s*['\"]([a-zA-Z0-9\-_]{32,})['\"]|PETALS_API_KEY\s*=\s*['\"]([a-zA-Z0-9\-_]{32,})['\"]|ALEPH_ALPHA_API_TOKEN\s*=\s*['\"]([a-zA-Z0-9\-_]{32,})['\"]|LAMBDA_API_KEY\s*=\s*['\"]([a-zA-Z0-9\-_]{32,})['\"]|BASE_URL\s*=\s*['\"]?https?:\/\/[a-zA-Z0-9\-_.]*key[a-zA-Z0-9\-_.]*['\"]?/i,
    confidence: 55,
    type: 'ENCRYPTION_KEY',
  },
  {
    name: 'OAuth Token',
    regex: /oauth[_-]?token\s*[:=]\s*['\"]([a-zA-Z0-9\-_]{32,})['\"]|access[_-]?token\s*[:=]\s*['\"]([a-zA-Z0-9\-_]{32,})['\"]|refresh[_-]?token\s*[:=]\s*['\"]([a-zA-Z0-9\-_]{32,})['\"]|['\"]access_token['\"]?\s*:\s*['\"]([a-zA-Z0-9\-_]{32,})['\"]|['\"]refresh_token['\"]?\s*:\s*['\"]([a-zA-Z0-9\-_]{32,})['\"]|['\"]oauth_token['\"]?\s*:\s*['\"]([a-zA-Z0-9\-_]{32,})['\"]|access_token\s*=\s*['\"]([a-zA-Z0-9\-_]{32,})['\"]|refresh_token\s*=\s*['\"]([a-zA-Z0-9\-_]{32,})['\"]|oauth_token\s*=\s*['\"]([a-zA-Z0-9\-_]{32,})['\"]|['\"]([a-zA-Z0-9\-_]{32,})['\"]?\s*\/\/\s*oauth.*token|['\"]([a-zA-Z0-9\-_]{32,})['\"]?\s*\/\/\s*access.*token|['\"]([a-zA-Z0-9\-_]{32,})['\"]?\s*\/\/\s*refresh.*token|OAUTH_TOKEN\s*=\s*['\"]([a-zA-Z0-9\-_]{32,})['\"]|ACCESS_TOKEN\s*=\s*['\"]([a-zA-Z0-9\-_]{32,})['\"]|REFRESH_TOKEN\s*=\s*['\"]([a-zA-Z0-9\-_]{32,})['\"]|BEARER_TOKEN\s*=\s*['\"]([a-zA-Z0-9\-_]{32,})['\"]|AUTHORIZATION_TOKEN\s*=\s*['\"]([a-zA-Z0-9\-_]{32,})['\"]|SESSION_TOKEN\s*=\s*['\"]([a-zA-Z0-9\-_]{32,})['\"]|TEMPORARY_TOKEN\s*=\s*['\"]([a-zA-Z0-9\-_]{32,})['\"]|EXPIRING_TOKEN\s*=\s*['\"]([a-zA-Z0-9\-_]{32,})['\"]|api[_-]?token\s*[:=]\s*['\"]([a-zA-Z0-9\-_]{32,})['\"]|['\"]api_token['\"]?\s*:\s*['\"]([a-zA-Z0-9\-_]{32,})['\"]|api_token\s*=\s*['\"]([a-zA-Z0-9\-_]{32,})['\"]|API_TOKEN\s*=\s*['\"]([a-zA-Z0-9\-_]{32,})['\"]|['\"]([a-zA-Z0-9\-_]{32,})['\"]?\s*\/\/\s*api.*token|auth[_-]?token\s*[:=]\s*['\"]([a-zA-Z0-9\-_]{32,})['\"]|['\"]auth_token['\"]?\s*:\s*['\"]([a-zA-Z0-9\-_]{32,})['\"]|auth_token\s*=\s*['\"]([a-zA-Z0-9\-_]{32,})['\"]|AUTH_TOKEN\s*=\s*['\"]([a-zA-Z0-9\-_]{32,})['\"]|['\"]([a-zA-Z0-9\-_]{32,})['\"]?\s*\/\/\s*auth.*token|authentication[_-]?token\s*[:=]\s*['\"]([a-zA-Z0-9\-_]{32,})['\"]|['\"]authentication_token['\"]?\s*:\s*['\"]([a-zA-Z0-9\-_]{32,})['\"]|authentication_token\s*=\s*['\"]([a-zA-Z0-9\-_]{32,})['\"]|AUTHENTICATION_TOKEN\s*=\s*['\"]([a-zA-Z0-9\-_]{32,})['\"]|['\"]([a-zA-Z0-9\-_]{32,})['\"]?\s*\/\/\s*authentication.*token|authorization[_-]?token\s*[:=]\s*['\"]([a-zA-Z0-9\-_]{32,})['\"]|['\"]authorization_token['\"]?\s*:\s*['\"]([a-zA-Z0-9\-_]{32,})['\"]|authorization_token\s*=\s*['\"]([a-zA-Z0-9\-_]{32,})['\"]|AUTHORIZATION_TOKEN\s*=\s*['\"]([a-zA-Z0-9\-_]{32,})['\"]|['\"]([a-zA-Z0-9\-_]{32,})['\"]?\s*\/\/\s*authorization.*token|validation[_-]?token\s*[:=]\s*['\"]([a-zA-Z0-9\-_]{32,})['\"]|['\"]validation_token['\"]?\s*:\s*['\"]([a-zA-Z0-9\-_]{32,})['\"]|validation_token\s*=\s*['\"]([a-zA-Z0-9\-_]{32,})['\"]|VALIDATION_TOKEN\s*=\s*['\"]([a-zA-Z0-9\-_]{32,})['\"]|['\"]([a-zA-Z0-9\-_]{32,})['\"]?\s*\/\/\s*validation.*token|verification[_-]?token\s*[:=]\s*['\"]([a-zA-Z0-9\-_]{32,})['\"]|['\"]verification_token['\"]?\s*:\s*['\"]([a-zA-Z0-9\-_]{32,})['\"]|verification_token\s*=\s*['\"]([a-zA-Z0-9\-_]{32,})['\"]|VERIFICATION_TOKEN\s*=\s*['\"]([a-zA-Z0-9\-_]{32,})['\"]|['\"]([a-zA-Z0-9\-_]{32,})['\"]?\s*\/\/\s*verification.*token|session[_-]?token\s*[:=]\s*['\"]([a-zA-Z0-9\-_]{32,})['\"]|['\"]session_token['\"]?\s*:\s*['\"]([a-zA-Z0-9\-_]{32,})['\"]|session_token\s*=\s*['\"]([a-zA-Z0-9\-_]{32,})['\"]|SESSION_TOKEN\s*=\s*['\"]([a-zA-Z0-9\-_]{32,})['\"]|['\"]([a-zA-Z0-9\-_]{32,})['\"]?\s*\/\/\s*session.*token|bearer[_-]?token\s*[:=]\s*['\"]([a-zA-Z0-9\-_]{32,})['\"]|['\"]bearer_token['\"]?\s*:\s*['\"]([a-zA-Z0-9\-_]{32,})['\"]|bearer_token\s*=\s*['\"]([a-zA-Z0-9\-_]{32,})['\"]|BEARER_TOKEN\s*=\s*['\"]([a-zA-Z0-9\-_]{32,})['\"]|['\"]([a-zA-Z0-9\-_]{32,})['\"]?\s*\/\/\s*bearer.*token|temporary[_-]?token\s*[:=]\s*['\"]([a-zA-Z0-9\-_]{32,})['\"]|['\"]temporary_token['\"]?\s*:\s*['\"]([a-zA-Z0-9\-_]{32,})['\"]|temporary_token\s*=\s*['\"]([a-zA-Z0-9\-_]{32,})['\"]|TEMPORARY_TOKEN\s*=\s*['\"]([a-zA-Z0-9\-_]{32,})['\"]|['\"]([a-zA-Z0-9\-_]{32,})['\"]?\s*\/\/\s*temporary.*token|id[_-]?token\s*[:=]\s*['\"]([a-zA-Z0-9\-_]{32,})['\"]|['\"]id_token['\"]?\s*:\s*['\"]([a-zA-Z0-9\-_]{32,})['\"]|id_token\s*=\s*['\"]([a-zA-Z0-9\-_]{32,})['\"]|ID_TOKEN\s*=\s*['\"]([a-zA-Z0-9\-_]{32,})['\"]|['\"]([a-zA-Z0-9\-_]{32,})['\"]?\s*\/\/\s*id.*token|identity[_-]?token\s*[:=]\s*['\"]([a-zA-Z0-9\-_]{32,})['\"]|['\"]identity_token['\"]?\s*:\s*['\"]([a-zA-Z0-9\-_]{32,})['\"]|identity_token\s*=\s*['\"]([a-zA-Z0-9\-_]{32,})['\"]|IDENTITY_TOKEN\s*=\s*['\"]([a-zA-Z0-9\-_]{32,})['\"]|['\"]([a-zA-Z0-9\-_]{32,})['\"]?\s*\/\/\s*identity.*token/i,
    confidence: 70,
    type: 'OAUTH_TOKEN',
  },
];

const INJECTION_PATTERNS = [
  {
    name: 'SQL Injection Risk',
    regex: /\.query\s*\(\s*[`'"][^`'"]*\$\{|database\.run\s*\(\s*[`'"][^`'"]*\$\{|sql\s*=\s*[`'"][^`'"]*\$\{|execute\s*\(\s*[`'"][^`'"]*\$\{|query\s*\(\s*[`'"][^`'"]*\+\s*|sql\s*=\s*[`'"][^`'"]*\+\s*|query\s*\(\s*template.*\$|execute\s*\(\s*format|db\.raw\s*\([`'"][^`'"]*\$\{/,
    severity: 'CRITICAL',
    cvssScore: 9.8,
    cwe: 'CWE-89',
    owasp: 'A03',
  },
  {
    name: 'Command Injection Risk',
    regex: /exec\s*\(\s*[`'"][^`'"]*\$\{|child_process\.exec\s*\(\s*[`'"][^`'"]*\+|spawn\s*\(\s*[`'"][^`'"]*\+|system\s*\([`'"][^`'"]*\$\{|os\.popen\s*\([`'"][^`'"]*\+|subprocess\.run\s*\([`'"][^`'"]*\+/,
    severity: 'CRITICAL',
    cvssScore: 9.9,
    cwe: 'CWE-78',
    owasp: 'A03',
  },
  {
    name: 'XSS Vulnerability - Unescaped Output',
    regex: /dangerouslySetInnerHTML\s*=|innerHTML\s*=\s*[^;]*req\.query|innerHTML\s*=\s*[^;]*req\.body|innerHTML\s*=\s*[^;]*\$\{|textContent\s*=\s*[^;]*req\.|\.html\s*\(\s*[^)]*req\./,
    severity: 'HIGH',
    cvssScore: 7.1,
    cwe: 'CWE-79',
    owasp: 'A03',
  },
];

/**
 * Detect rate limiting implementation
 */
function detectRateLimiting(codeFiles) {
  const findings = [];
  const detectedEndpoints = new Set();

  let rateLimiterFound = false;
  let detectedFramework = null;
  let rateLimiterFile = null;
  let rateLimiterLine = null;

  // Scan for rate limiter packages
  codeFiles.forEach(file => {
    if (rateLimiterFound) return;
    
    const content = file.content.toLowerCase();
    Object.entries(RATE_LIMITER_PATTERNS).forEach(([packageName, pattern]) => {
      if (pattern.regex.test(file.content)) {
        rateLimiterFound = true;
        detectedFramework = pattern.framework;
        rateLimiterFile = file.path;
        // Find line number
        const lines = file.content.split('\n');
        lines.forEach((line, idx) => {
          if (pattern.regex.test(line)) {
            rateLimiterLine = idx + 1;
          }
        });
      }
    });
  });

  // Detect endpoints without rate limiting
  codeFiles.forEach(file => {
    const content = file.content;
    
    // Find all endpoints
    let match;
    const endpointRegex = /router\.(get|post|put|delete|patch|all)\s*\(\s*['"]([^'"]+)['"]/g;
    while ((match = endpointRegex.exec(content)) !== null) {
      const [fullMatch, method, endpoint] = match;
      const lineNum = content.substring(0, match.index).split('\n').length;
      
      // Check if this specific route has rate limiter middleware
      const routeContext = content.substring(match.index, match.index + 500);
      const hasRateLimit = /rateLimit|limiter|rate.*limit|throttle/i.test(routeContext);
      
      if (!hasRateLimit) {
        detectedEndpoints.add({
          endpoint,
          method: method.toUpperCase(),
          file: file.path,
          line: lineNum,
        });
      }
    }
  });

  const checkedPackages = Object.keys(RATE_LIMITER_PATTERNS).join(", ");

  // Generate finding if rate limiting is missing on any endpoint
  if (detectedEndpoints.size > 0) {
    const endpointList = Array.from(detectedEndpoints);
    findings.push({
      title: 'Missing Rate Limiting on API Routes',
      severity: 'HIGH',
      cvssScore: 7.5,
      confidenceScore: 95,
      description: `${Array.from(detectedEndpoints).length} authentication endpoints lack rate limiting protection. This allows attackers to perform brute force attacks.`,
      affectedFile: Array.from(detectedEndpoints)[0]?.file || 'Unknown',
      lineNumber: Array.from(detectedEndpoints)[0]?.line || null,
      affectedEndpoints: Array.from(detectedEndpoints).map(ep => `${ep.method} ${ep.endpoint}`),
      detectionSource: 'Static Analysis',
      cveIds: [],
      cweMappings: ['CWE-307', 'CWE-400'],
      owaspMappings: ['A04', 'A07'],
      technicalEvidence: [
        `Scanned for rate-limit packages: ${checkedPackages}`,
        rateLimiterFound
          ? `${detectedFramework} rate limiter import found in ${rateLimiterFile}:${rateLimiterLine} but not applied to listed routes`
          : `No express-rate-limit, flask-limiter, django-ratelimit, or slowapi import detected in repository`,
        `${endpointList.length} route(s) lack rate-limit middleware in handler context`,
        `Routes: ${endpointList.map((ep) => `${ep.method} ${ep.endpoint} (${ep.file}:${ep.line})`).join("; ")}`,
        "Conclusion reached via static import analysis + per-route middleware pattern match (not AI inference)",
      ],
      remediationSteps: [
        rateLimiterFound ? `Apply rate limiter middleware to authentication endpoints` : `Install rate limiter: npm install express-rate-limit`,
        `Configure rate limiter for login endpoint:\nconst rateLimit = require('express-rate-limit');\nconst loginLimiter = rateLimit({ windowMs: 15*60*1000, max: 5 });`,
        `Apply middleware to routes:\nrouter.post('/login', loginLimiter, authController.login);`,
        `Test with multiple rapid requests to ensure rate limiting is working`,
      ],
      impact: `Without rate limiting, attackers can perform brute force attacks on authentication endpoints, potentially compromising user accounts.`,
    });
  }

  return findings;
}

/**
 * Scan code for secrets
 */
function scanForSecrets(codeFiles) {
  const secrets = [];

  codeFiles.forEach(file => {
    // Skip binary files and certain extensions
    if (/\.(png|jpg|jpeg|gif|svg|pdf|zip|bin|exe)$/i.test(file.path)) return;
    
    const lines = file.content.split('\n');
    
    lines.forEach((line, lineIdx) => {
      // Skip comments and empty lines
      if (line.trim().startsWith('//') || line.trim().startsWith('#') || !line.trim()) return;
      
      SECRET_PATTERNS.forEach(pattern => {
        if (pattern.regex.test(line)) {
          secrets.push({
            name: pattern.name,
            type: pattern.type,
            file: file.path,
            line: lineIdx + 1,
            confidenceScore: pattern.confidence,
            evidence: `Pattern matched in ${file.path} at line ${lineIdx + 1}`,
          });
        }
      });
    });
  });

  return secrets;
}

/**
 * Scan for injection vulnerabilities
 */
function scanForInjectionVulnerabilities(codeFiles) {
  const findings = [];

  codeFiles.forEach(file => {
    const lines = file.content.split('\n');
    
    lines.forEach((line, lineIdx) => {
      INJECTION_PATTERNS.forEach(pattern => {
        if (pattern.regex.test(line)) {
          findings.push({
            title: pattern.name,
            severity: pattern.severity,
            cvssScore: pattern.cvssScore,
            confidenceScore: 85,
            description: `Potential ${pattern.name.toLowerCase()} detected in code.`,
            affectedFile: file.path,
            lineNumber: lineIdx + 1,
            detectionSource: 'Static Analysis',
            cveIds: [],
            cweMappings: [pattern.cwe],
            owaspMappings: [pattern.owasp],
            technicalEvidence: [
              `Pattern matched: ${line.trim()}`,
              `Potential user input concatenation detected`,
              `Consider using parameterized queries or sanitization`,
            ],
            remediationSteps: [
              `Use prepared statements or parameterized queries`,
              `Implement input validation and sanitization`,
              `Use ORM libraries that handle escaping automatically`,
              `Apply principle of least privilege to database connections`,
            ],
            impact: `${pattern.name} could allow attackers to execute arbitrary code or access unauthorized data.`,
          });
        }
      });
    });
  });

  return findings;
}

module.exports = {
  detectRateLimiting,
  scanForSecrets,
  scanForInjectionVulnerabilities,
  SECRET_PATTERNS,
  RATE_LIMITER_PATTERNS,
  INJECTION_PATTERNS,
};
