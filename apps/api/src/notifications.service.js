"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
var __metadata = (this && this.__metadata) || function (k, v) {
    if (typeof Reflect === "object" && typeof Reflect.metadata === "function") return Reflect.metadata(k, v);
};
var __param = (this && this.__param) || function (paramIndex, decorator) {
    return function (target, key) { decorator(target, key, paramIndex); }
};
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.NotificationsService = void 0;
exports.isAllowedPushEndpoint = isAllowedPushEndpoint;
const common_1 = require("@nestjs/common");
const prisma_service_js_1 = require("./prisma.service.js");
const web_push_1 = __importDefault(require("web-push"));
const node_crypto_1 = require("node:crypto");
const MAX_PUSH_SUBSCRIPTIONS_PER_USER = 10;
const DEFAULT_PUSH_ENDPOINT_DOMAINS = ['fcm.googleapis.com', 'push.services.mozilla.com', 'push.apple.com', 'notify.windows.com'];
class TooManyRequestsException extends common_1.HttpException {
    constructor(message) { super(message, 429); }
}
function isAllowedPushEndpoint(endpoint) {
    if (endpoint.length > 2048)
        return false;
    let url;
    try {
        url = new URL(endpoint);
    }
    catch {
        return false;
    }
    if (url.protocol !== 'https:' || (url.port && url.port !== '443') || url.username || url.password || url.hash)
        return false;
    const hostname = url.hostname.toLowerCase().replace(/\.$/, '');
    const configuredDomains = (process.env.PUSH_ALLOWED_ENDPOINT_DOMAINS ?? '').split(',').map(domain => domain.trim().toLowerCase().replace(/^\./, '').replace(/\.$/, '')).filter(Boolean);
    return [...DEFAULT_PUSH_ENDPOINT_DOMAINS, ...configuredDomains].some(domain => hostname === domain || hostname.endsWith(`.${domain}`));
}
const DAILY_REMINDER_MESSAGES = [
    { title: 'Bạn lại quên ghi chi tiêu rồi nè!', body: 'Không sao, BudgetMap ở đây nhắc bạn lưu lại liền đây.' },
    { title: 'Hôm nay ví mình đi đâu rồi ta?', body: 'Kể BudgetMap nghe vài khoản bạn vừa chi nha, ghi nhanh lắm!' },
    { title: 'A lô, có khoản chi cần ghi nhớ!', body: 'Mở sổ ra cập nhật một chút để số dư khỏi chơi trốn tìm nhé.' },
    { title: 'Một phút thôi, ví vui cả ngày!', body: 'Ghi lại chi tiêu ngay bây giờ để ngân sách luôn trong tầm tay.' },
    { title: 'Ly cà phê cũng muốn được ghi tên đó!', body: 'Đừng để mấy khoản nhỏ lẻ lẻn mất khỏi sổ chi tiêu nha.' },
    { title: 'Sắp hết ngày, mình điểm danh khoản chi nhé!', body: 'Ghi lại hôm nay cho ngày mai khỏi phải ngồi nhớ ngược nhớ xuôi.' },
    { title: 'BudgetMap ghé thăm bạn đây!', body: 'Có khoản nào vừa tiêu thì ghi nhanh vào sổ cùng mình nha.' },
    { title: 'Ghi đều tay, cuối tháng thảnh thơi!', body: 'Cập nhật chi tiêu hôm nay để xem tiền của mình đi đâu nhé.' },
    { title: 'Ngân sách đang gọi bạn kìa!', body: 'Vào xem hôm nay đã chi gì và ví còn khỏe không nào.' },
    { title: 'Ghi liền kẻo trí nhớ nghỉ giải lao!', body: 'Thêm khoản chi ngay lúc này, vài giây thôi là xong ấy mà.' },
    { title: 'Bạn quản lý tiền cừ lắm đó!', body: 'Thêm một chút đều đặn hôm nay là kế hoạch tháng càng chuẩn nha.' },
    { title: 'Chốt sổ hôm nay thôi bạn ơi!', body: 'Ghi lại vài khoản đã chi rồi thảnh thơi khép lại một ngày nhé.' },
    { title: 'Hóa đơn đang chờ được lên sổ kìa!', body: 'Chụp ảnh hóa đơn để BudgetMap giúp bạn lưu khoản chi thật nhanh.' },
    { title: 'Tách! Hóa đơn đã được ghi nhớ', body: 'Dùng tính năng quét hóa đơn, đỡ phải nhập từng khoản nha.' },
    { title: 'Đừng để hóa đơn đi lạc nhé!', body: 'Chụp lại hóa đơn ngay để khoản chi không trốn khỏi sổ mình.' },
    { title: 'Một tấm ảnh, xong ngay khoản chi!', body: 'Mở tính năng quét hóa đơn và để BudgetMap phụ bạn một tay.' },
    { title: 'Mua xong rồi, quét hóa đơn thôi!', body: 'Lưu giao dịch ngay khi còn nhớ rõ mình vừa sắm gì nha.' },
    { title: 'Hóa đơn hóa thành giao dịch, nghe tiện chưa!', body: 'Chụp hóa đơn để thêm khoản chi vào sổ nhanh gọn lẹ.' },
    { title: 'Camera sẵn sàng, hóa đơn đâu nào?', body: 'Quét hóa đơn để theo dõi số tiền đã mua mà không cần nhớ dai.' },
    { title: 'Tách một cái, chi tiêu vào sổ!', body: 'Chụp hóa đơn và để BudgetMap giúp bạn ghi lại giao dịch nhé.' },
    { title: 'Ví vừa kể chuyện gì với bạn đó?', body: 'Ghé ghi lại vài khoản chi nha, BudgetMap hứa nghe không phán xét!' },
];
const DAILY_REMINDER_TIMES = ['13:00', '18:00', '22:00'];
const MONTHLY_REMINDER_TIME = '20:00';
const MONTHLY_PLAN_MESSAGES = [
    { title: 'Sang tháng mình tính trước nhé!', body: 'Ngày 25 rồi đó, ghé tạo kế hoạch tháng sau để tiền nong khỏi chạy lung tung nha.' },
    { title: 'Kế hoạch tháng mới đang chờ bạn', body: 'Dành vài phút dự trù thu chi tháng sau, BudgetMap phụ bạn giữ mọi thứ ngăn nắp.' },
    { title: 'Lên kế hoạch trước, ví đỡ bất ngờ!', body: 'Tạo kế hoạch cho tháng sau ngay hôm nay để biết tiền sẽ đi đâu về đâu nhé.' },
    { title: 'Ngày 25: hẹn ví mình lên kế hoạch!', body: 'Chọn ngân sách và mục tiêu tiết kiệm cho tháng tới trước khi lịch lật trang nha.' },
    { title: 'Tháng sau mình để dành được bao nhiêu ta?', body: 'Mở kế hoạch tháng mới và đặt trước khoản chi, khoản tiết kiệm cho mình nhé.' },
];
const MONTHLY_REVIEW_MESSAGES = [
    { title: 'Tháng trước tiền vào, tiền ra thế nào?', body: 'Bản tổng kết dòng tiền đã sẵn sàng. Ghé xem và so sánh với tháng trước nữa nhé!' },
    { title: 'Cùng nhìn lại hành trình tiền bạc nào!', body: 'Mở mục Phân tích để xem thu chi tháng vừa rồi và so sánh các tháng nha.' },
    { title: 'Tiền tháng rồi đã đi du lịch đâu?', body: 'Xem thống kê dòng tiền tháng trước để khám phá khoản nào tăng, khoản nào giảm nhé.' },
    { title: 'Báo cáo tháng trước vừa lên sóng!', body: 'Ghé Phân tích xem tổng thu chi và đối chiếu với tháng trước nữa nha.' },
    { title: 'Một tháng chi tiêu, nhiều điều hay ho!', body: 'Xem lại dòng tiền tháng vừa rồi để hiểu thói quen và chuẩn bị tháng này tốt hơn.' },
];
let NotificationsService = class NotificationsService {
    constructor(db) {
        this.db = db;
    }
    async list(userId) {
        const [items, unreadCount, dailyReminderEnabled] = await Promise.all([
            this.db.notification.findMany({ where: { userId }, orderBy: { createdAt: 'desc' }, take: 100 }),
            this.db.notification.count({ where: { userId, readAt: null } }),
            this.db.user.findUniqueOrThrow({ where: { id: userId }, select: { dailyReminderEnabled: true, dailyReminderTimes: true } }),
        ]);
        return { items, unreadCount, dailyReminderEnabled: dailyReminderEnabled.dailyReminderEnabled,
            dailyReminderTimes: DAILY_REMINDER_TIMES,
            pushConfigured: Boolean(process.env.VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY) };
    }
    async updateReminder(userId, input) {
        if (!input || typeof input.enabled !== 'boolean' || !Array.isArray(input.times) || input.times.length !== DAILY_REMINDER_TIMES.length || DAILY_REMINDER_TIMES.some((time) => !input.times.includes(time)) || input.times.some((time) => !DAILY_REMINDER_TIMES.includes(time)))
            throw new common_1.BadRequestException('INVALID_REMINDER_SETTINGS');
        const updated = await this.db.user.update({ where: { id: userId }, data: { dailyReminderTime: DAILY_REMINDER_TIMES[0], dailyReminderTimes: DAILY_REMINDER_TIMES, dailyReminderEnabled: input.enabled } });
        return { dailyReminderTimes: updated.dailyReminderTimes, dailyReminderEnabled: updated.dailyReminderEnabled };
    }
    async subscribe(userId, input) {
        if (!input || typeof input.endpoint !== 'string' || typeof input.keys?.p256dh !== 'string' || typeof input.keys?.auth !== 'string')
            throw new common_1.BadRequestException('INVALID_PUSH_ENDPOINT');
        if (!isAllowedPushEndpoint(input.endpoint) || !/^[A-Za-z0-9_-]{80,100}$/.test(input.keys.p256dh) || !/^[A-Za-z0-9_-]{16,64}$/.test(input.keys.auth))
            throw new common_1.BadRequestException('INVALID_PUSH_ENDPOINT');
        await this.db.$transaction(async (tx) => {
            await tx.$queryRaw `SELECT "id" FROM "User" WHERE "id" = ${userId} FOR UPDATE`;
            const existing = await tx.pushSubscription.findUnique({ where: { endpoint: input.endpoint }, select: { userId: true } });
            if (existing && existing.userId !== userId)
                throw new common_1.ForbiddenException('PUSH_ENDPOINT_OWNED_BY_ANOTHER_USER');
            if (existing) {
                await tx.pushSubscription.update({ where: { endpoint: input.endpoint }, data: { p256dh: input.keys.p256dh, auth: input.keys.auth } });
            }
            else {
                const count = await tx.pushSubscription.count({ where: { userId } });
                if (count >= MAX_PUSH_SUBSCRIPTIONS_PER_USER)
                    throw new TooManyRequestsException('PUSH_SUBSCRIPTION_LIMIT');
                const claimed = await tx.$queryRaw `
          INSERT INTO "PushSubscription" ("id", "userId", "endpoint", "p256dh", "auth")
          VALUES (${(0, node_crypto_1.randomUUID)()}, ${userId}, ${input.endpoint}, ${input.keys.p256dh}, ${input.keys.auth})
          ON CONFLICT ("endpoint") DO UPDATE SET "p256dh" = EXCLUDED."p256dh", "auth" = EXCLUDED."auth"
          WHERE "PushSubscription"."userId" = EXCLUDED."userId"
          RETURNING "userId"
        `;
                if (!claimed.length)
                    throw new common_1.ForbiddenException('PUSH_ENDPOINT_OWNED_BY_ANOTHER_USER');
            }
            await tx.user.update({ where: { id: userId }, data: { dailyReminderEnabled: true } });
        });
        return { enabled: true };
    }
    async unsubscribe(userId) {
        await this.db.$transaction([
            this.db.pushSubscription.deleteMany({ where: { userId } }),
            this.db.user.update({ where: { id: userId }, data: { dailyReminderEnabled: false } }),
        ]);
        return { enabled: false };
    }
    async sendTestPush(userId) {
        if (process.env.NODE_ENV === 'production')
            throw new common_1.ForbiddenException();
        if (!process.env.VAPID_PUBLIC_KEY || !process.env.VAPID_PRIVATE_KEY)
            throw new common_1.ForbiddenException('PUSH_NOT_CONFIGURED');
        const subscriptions = await this.db.pushSubscription.findMany({ where: { userId } });
        if (!subscriptions.length)
            throw new common_1.ForbiddenException('PUSH_SUBSCRIPTION_NOT_FOUND');
        web_push_1.default.setVapidDetails(process.env.VAPID_SUBJECT ?? 'mailto:hello@budgetmap.app', process.env.VAPID_PUBLIC_KEY, process.env.VAPID_PRIVATE_KEY);
        const payload = JSON.stringify({ title: 'Thông báo thử BudgetMap', body: 'Thông báo đẩy trên thiết bị của bạn đã hoạt động.', url: '/notifications', tag: `test-push-${Date.now()}` });
        const results = await Promise.all(subscriptions.map((subscription) => this.sendPush(subscription, payload)));
        const sent = results.filter((result) => result === 'sent').length;
        const failed = results.filter((result) => result === 'failed').length;
        const expired = results.filter((result) => result === 'expired').length;
        if (!sent)
            throw new common_1.ServiceUnavailableException('PUSH_DELIVERY_FAILED');
        return { sent, failed, expired };
    }
    async sendPush(subscription, payload) {
        try {
            await web_push_1.default.sendNotification({ endpoint: subscription.endpoint, keys: { p256dh: subscription.p256dh, auth: subscription.auth } }, payload);
            return 'sent';
        }
        catch (error) {
            const statusCode = error.statusCode;
            if (statusCode === 404 || statusCode === 410) {
                await this.db.pushSubscription.deleteMany({ where: { id: subscription.id } });
                return 'expired';
            }
            return 'failed';
        }
    }
    async markRead(userId, id) {
        await this.db.notification.updateMany({ where: { id, userId, readAt: null }, data: { readAt: new Date() } });
        return { ok: true };
    }
    async markAllRead(userId) {
        await this.db.notification.updateMany({ where: { userId, readAt: null }, data: { readAt: new Date() } });
        return { ok: true };
    }
    async dispatch(secret) {
        const expected = process.env.CRON_SECRET;
        if (!expected || secret !== `Bearer ${expected}`)
            throw new common_1.ForbiddenException();
        const now = new Date();
        const localNow = new Date(now.getTime() + 7 * 60 * 60 * 1000);
        const dispatchWindow = new Map();
        for (let offset = 0; offset <= 5; offset++) {
            const scheduledAt = new Date(localNow.getTime() - offset * 60_000);
            const time = `${String(scheduledAt.getUTCHours()).padStart(2, '0')}:${String(scheduledAt.getUTCMinutes()).padStart(2, '0')}`;
            const date = `${scheduledAt.getUTCFullYear()}-${String(scheduledAt.getUTCMonth() + 1).padStart(2, '0')}-${String(scheduledAt.getUTCDate()).padStart(2, '0')}`;
            dispatchWindow.set(time, date);
        }
        const dueTimes = DAILY_REMINDER_TIMES.filter((time) => dispatchWindow.has(time));
        const localYear = localNow.getUTCFullYear();
        const localMonth = String(localNow.getUTCMonth() + 1).padStart(2, '0');
        const nextPlanMonth = new Date(Date.UTC(localYear, localNow.getUTCMonth() + 1, 1));
        const reviewMonth = new Date(Date.UTC(localYear, localNow.getUTCMonth() - 1, 1));
        const monthlyEvent = dispatchWindow.has(MONTHLY_REMINDER_TIME) && localNow.getUTCDate() === 25
            ? { kind: 'MONTHLY_PLAN_REMINDER', dateKey: `${localYear}-${localMonth}`, messages: MONTHLY_PLAN_MESSAGES, path: `/plans/${nextPlanMonth.getUTCFullYear()}/${String(nextPlanMonth.getUTCMonth() + 1).padStart(2, '0')}` }
            : dispatchWindow.has(MONTHLY_REMINDER_TIME) && localNow.getUTCDate() === 1
                ? { kind: 'MONTHLY_REVIEW_REMINDER', dateKey: `${localYear}-${localMonth}`, messages: MONTHLY_REVIEW_MESSAGES, path: `/analysis?month=${reviewMonth.getUTCFullYear()}-${String(reviewMonth.getUTCMonth() + 1).padStart(2, '0')}` }
                : null;
        const users = dueTimes.length || monthlyEvent ? await this.db.user.findMany({ where: { dailyReminderEnabled: true }, include: { pushSubscriptions: true } }) : [];
        const canPush = Boolean(process.env.VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY);
        if (canPush)
            web_push_1.default.setVapidDetails(process.env.VAPID_SUBJECT ?? 'mailto:hello@budgetmap.app', process.env.VAPID_PUBLIC_KEY, process.env.VAPID_PRIVATE_KEY);
        let created = 0;
        let pushSent = 0;
        let pushFailed = 0;
        for (const user of users) {
            const recentMessages = await this.db.notification.findMany({ where: { userId: user.id, kind: 'DAILY_REMINDER' }, orderBy: { createdAt: 'desc' }, take: DAILY_REMINDER_MESSAGES.length - 1, select: { title: true, body: true } });
            const recentKeys = new Set(recentMessages.map(({ title, body }) => `${title}\n${body}`));
            for (const time of dueTimes) {
                const freshMessages = DAILY_REMINDER_MESSAGES.filter(({ title, body }) => !recentKeys.has(`${title}\n${body}`));
                const message = (freshMessages.length ? freshMessages : DAILY_REMINDER_MESSAGES)[Math.floor(Math.random() * (freshMessages.length || DAILY_REMINDER_MESSAGES.length))];
                const slotKey = `${dispatchWindow.get(time)}-${time}`;
                const inserted = await this.db.notification.createMany({ data: [{ userId: user.id, kind: 'DAILY_REMINDER', dateKey: slotKey, ...message }], skipDuplicates: true });
                if (inserted.count) {
                    created++;
                    recentKeys.add(`${message.title}\n${message.body}`);
                }
                const notification = await this.db.notification.findUniqueOrThrow({ where: { userId_kind_dateKey: { userId: user.id, kind: 'DAILY_REMINDER', dateKey: slotKey } } });
                if (!canPush)
                    continue;
                const payload = JSON.stringify({ title: notification.title, body: notification.body, url: '/notifications', tag: `daily-reminder-${slotKey}` });
                for (const sub of user.pushSubscriptions) {
                    const result = await this.sendPush(sub, payload);
                    if (result === 'sent')
                        pushSent++;
                    if (result === 'failed')
                        pushFailed++;
                }
            }
            if (monthlyEvent) {
                const recentMessages = await this.db.notification.findMany({ where: { userId: user.id, kind: monthlyEvent.kind }, orderBy: { createdAt: 'desc' }, take: monthlyEvent.messages.length - 1, select: { title: true, body: true } });
                const recentKeys = new Set(recentMessages.map(({ title, body }) => `${title}\n${body}`));
                const freshMessages = monthlyEvent.messages.filter(({ title, body }) => !recentKeys.has(`${title}\n${body}`));
                const pool = freshMessages.length ? freshMessages : monthlyEvent.messages;
                const message = pool[Math.floor(Math.random() * pool.length)];
                const inserted = await this.db.notification.createMany({ data: [{ userId: user.id, kind: monthlyEvent.kind, dateKey: monthlyEvent.dateKey, ...message }], skipDuplicates: true });
                if (inserted.count) {
                    created++;
                }
                const notification = await this.db.notification.findUniqueOrThrow({ where: { userId_kind_dateKey: { userId: user.id, kind: monthlyEvent.kind, dateKey: monthlyEvent.dateKey } } });
                if (canPush) {
                    const payload = JSON.stringify({ title: notification.title, body: notification.body, url: monthlyEvent.path, tag: `${monthlyEvent.kind}-${monthlyEvent.dateKey}` });
                    for (const sub of user.pushSubscriptions) {
                        const result = await this.sendPush(sub, payload);
                        if (result === 'sent')
                            pushSent++;
                        if (result === 'failed')
                            pushFailed++;
                    }
                }
            }
        }
        if (pushFailed)
            throw new common_1.ServiceUnavailableException(`PUSH_DELIVERY_FAILED:${pushFailed}`);
        return { dateKey: [...dispatchWindow.values()][0], eligibleUsers: users.length, created, pushConfigured: canPush, pushSent };
    }
};
exports.NotificationsService = NotificationsService;
exports.NotificationsService = NotificationsService = __decorate([
    (0, common_1.Injectable)(),
    __param(0, (0, common_1.Inject)(prisma_service_js_1.PrismaService)),
    __metadata("design:paramtypes", [prisma_service_js_1.PrismaService])
], NotificationsService);
