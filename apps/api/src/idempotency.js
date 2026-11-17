"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.requestHash = requestHash;
exports.ensureSameRequest = ensureSameRequest;
exports.isUniqueConstraintError = isUniqueConstraintError;
const common_1 = require("@nestjs/common");
const node_crypto_1 = require("node:crypto");
function requestHash(value) {
    return (0, node_crypto_1.createHash)('sha256').update(JSON.stringify(value)).digest('hex');
}
function ensureSameRequest(savedHash, incomingHash) {
    if (savedHash !== incomingHash) {
        throw new common_1.ConflictException('IDEMPOTENCY_KEY_REUSED');
    }
}
function isUniqueConstraintError(error) {
    return typeof error === 'object' && error !== null && 'code' in error && error.code === 'P2002';
}
