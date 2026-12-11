import 'reflect-metadata';
import {RequestMethod,ValidationPipe} from '@nestjs/common';
import {NestFactory} from '@nestjs/core';
import cookieParser from 'cookie-parser';
import {applySecurityMiddleware,resolveTrustedProxyCidrs} from './security-middleware.js';
import {AppModule} from './app.module.js';
async function bootstrap():Promise<void>{const trustedProxies=resolveTrustedProxyCidrs();const app=await NestFactory.create(AppModule);app.enableShutdownHooks();app.setGlobalPrefix('api',{exclude:[{path:'health',method:RequestMethod.GET}]});app.getHttpAdapter().getInstance().set('trust proxy',trustedProxies.length?trustedProxies:false);app.use(cookieParser());applySecurityMiddleware(app);app.useGlobalPipes(new ValidationPipe({whitelist:true,forbidNonWhitelisted:true,transform:true}));await app.listen(Number(process.env.API_PORT??3001),process.env.API_HOST??'0.0.0.0');}void bootstrap();
