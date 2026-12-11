"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
require("reflect-metadata");
const common_1 = require("@nestjs/common");
const core_1 = require("@nestjs/core");
const cookie_parser_1 = __importDefault(require("cookie-parser"));
const security_middleware_js_1 = require("./security-middleware.js");
const app_module_js_1 = require("./app.module.js");
async function bootstrap() { const trustedProxies = (0, security_middleware_js_1.resolveTrustedProxyCidrs)(); const app = await core_1.NestFactory.create(app_module_js_1.AppModule); app.enableShutdownHooks(); app.setGlobalPrefix('api', { exclude: [{ path: 'health', method: common_1.RequestMethod.GET }] }); app.getHttpAdapter().getInstance().set('trust proxy', trustedProxies.length ? trustedProxies : false); app.use((0, cookie_parser_1.default)()); (0, security_middleware_js_1.applySecurityMiddleware)(app); app.useGlobalPipes(new common_1.ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true })); await app.listen(Number(process.env.API_PORT ?? 3001), process.env.API_HOST ?? '0.0.0.0'); }
void bootstrap();
