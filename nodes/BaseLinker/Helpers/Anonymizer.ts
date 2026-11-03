import { IBaseLinkerOrder } from '../Orders/OrdersInterface';
import { IBaseLinkerOrderReturn } from '../OrderReturns/OrderReturnsInterface';
import { IBaseLinkerCrmClient } from '../Crm/CrmInterface';

/**
 * Masks full name by retaining the first letter of each name part and replacing the rest with asterisks.
 * e.g. "Jan Kowalski" -> "J** K*******"
 */
export function maskFullName(name?: string): string {
	if (!name || typeof name !== 'string') return '';
	const trimmed = name.trim();
	if (!trimmed) return '';

	return trimmed
		.split(/\s+/)
		.map((part) => {
			if (part.length <= 1) return part;
			if (part.length === 2) return `${part[0]}*`;
			return `${part[0]}${'*'.repeat(part.length - 1)}`;
		})
		.join(' ');
}

/**
 * Masks email address while preserving first/last characters of local part and domain extension.
 * e.g. "jan.kowalski@example.com" -> "j***i@e***.com"
 */
export function maskEmail(email?: string): string {
	if (!email || typeof email !== 'string') return '';
	const trimmed = email.trim();
	if (!trimmed.includes('@')) return '***';

	const atIndex = trimmed.indexOf('@');
	const local = trimmed.slice(0, atIndex);
	const domain = trimmed.slice(atIndex + 1);

	let maskedLocal: string;
	if (local.length <= 1) {
		maskedLocal = '*';
	} else if (local.length === 2) {
		maskedLocal = `${local[0]}*`;
	} else {
		maskedLocal = `${local[0]}***${local[local.length - 1]}`;
	}

	let maskedDomain: string;
	const dotIndex = domain.lastIndexOf('.');
	if (dotIndex > 0) {
		const domainName = domain.slice(0, dotIndex);
		const tld = domain.slice(dotIndex);
		maskedDomain = `${domainName[0]}***${tld}`;
	} else {
		maskedDomain = `${domain[0]}***`;
	}

	return `${maskedLocal}@${maskedDomain}`;
}

/**
 * Masks phone number preserving country code prefix (if present) and the last 3 digits.
 * e.g. "+48123456789" -> "+48 *** *** 789"
 */
export function maskPhone(phone?: string): string {
	if (!phone || typeof phone !== 'string') return '';
	const trimmed = phone.trim();
	const digits = trimmed.replace(/\D/g, '');
	if (digits.length < 3) return '***';

	const last3 = digits.slice(-3);
	let prefix = '';
	if (trimmed.startsWith('+')) {
		const spaceMatch = trimmed.match(/^\+(\d{1,3})\s/);
		if (spaceMatch) {
			prefix = `+${spaceMatch[1]} `;
		} else if (digits.length > 9) {
			const ccLength = digits.length - 9;
			prefix = `+${digits.slice(0, ccLength)} `;
		} else {
			prefix = '+ ';
		}
	}

	return `${prefix}*** *** ${last3}`;
}

/**
 * Masks user login / marketplace nickname.
 * e.g. "jan_kowalski" -> "j***i"
 */
export function maskLogin(login?: string): string {
	if (!login || typeof login !== 'string') return '';
	const trimmed = login.trim();
	if (trimmed.length <= 1) return '*';
	if (trimmed.length === 2) return `${trimmed[0]}*`;
	return `${trimmed[0]}***${trimmed[trimmed.length - 1]}`;
}

/**
 * Replaces street address and building number with a standard redaction marker.
 */
export function maskAddress(address?: string): string {
	if (!address || typeof address !== 'string') return '';
	return '[MASKED]';
}

/**
 * Masks tax identification number (NIP) preserving the last 4 digits.
 * e.g. "1234567890" -> "******7890"
 */
export function maskNip(nip?: string): string {
	if (!nip || typeof nip !== 'string') return '';
	const clean = nip.trim().replace(/\D/g, '');
	if (clean.length < 4) return '***';
	const last4 = clean.slice(-4);
	return `******${last4}`;
}

/**
 * Masks bank account number (NRB / IBAN) preserving country code (if present) and last 4 digits.
 * e.g. "PL12345678901234567890123456" -> "PL** **** **** **** 3456"
 * e.g. "12345678901234567890123456" -> "** **** **** **** 3456"
 */
export function maskBankAccount(account?: string): string {
	if (!account || typeof account !== 'string') return '';
	const clean = account.trim().replace(/\s+/g, '');
	if (clean.length < 4) return '***';

	let prefix = '';
	let digits = clean;
	if (/^[A-Z]{2}/i.test(clean)) {
		prefix = clean.slice(0, 2).toUpperCase();
		digits = clean.slice(2);
	}

	if (digits.length < 4) return `${prefix}***`;
	const last4 = digits.slice(-4);
	const prefixPart = prefix ? `${prefix}** ` : '** ';
	return `${prefixPart}**** **** **** ${last4}`;
}

/**
 * Masks SWIFT / BIC code.
 */
export function maskSwift(swift?: string): string {
	if (!swift || typeof swift !== 'string') return '';
	return '[MASKED_SWIFT]';
}

/**
 * Scrubs emails, phone numbers, and bank account numbers from unstructured user comments.
 */
export function scrubUserComments(comments?: string): string {
	if (!comments || typeof comments !== 'string') return '';
	let scrubbed = comments;

	// Scrub email addresses
	scrubbed = scrubbed.replace(/[\w.+-]+@[\w.-]+\.[a-zA-Z]{2,}/g, '[EMAIL]');

	// Scrub bank account numbers (with optional PL prefix and spaces/dashes, min 16 digits)
	scrubbed = scrubbed.replace(/\b(?:PL)?\s*(?:\d[\s-]?){16,32}\b/gi, '[ACCOUNT]');

	// Scrub telephone numbers (Polish and international 9-12 digits with separators)
	scrubbed = scrubbed.replace(/(?:\+?\d{1,3}[\s-]?)?(?:\d[\s-]?){8,11}\d\b/g, '[PHONE]');

	return scrubbed;
}

/**
 * Anonymizes an order object according to GDPR/RODO guidelines for AI tools and MCP.
 * Preserves admin_comments, extra_field_1, extra_field_2, and custom_extra_fields untouched.
 */
export function anonymizeOrder(order: IBaseLinkerOrder): IBaseLinkerOrder {
	const cloned: IBaseLinkerOrder = { ...order };

	if (cloned.delivery_fullname) cloned.delivery_fullname = maskFullName(cloned.delivery_fullname);
	if (cloned.email) cloned.email = maskEmail(cloned.email);
	if (cloned.phone) cloned.phone = maskPhone(cloned.phone);
	if (cloned.user_login) cloned.user_login = maskLogin(cloned.user_login);
	if (cloned.delivery_address) cloned.delivery_address = maskAddress(cloned.delivery_address);

	if (cloned.invoice_fullname) cloned.invoice_fullname = maskFullName(cloned.invoice_fullname);
	if (cloned.invoice_address) cloned.invoice_address = maskAddress(cloned.invoice_address);
	if (cloned.invoice_nip) cloned.invoice_nip = maskNip(cloned.invoice_nip);

	if (cloned.user_comments) cloned.user_comments = scrubUserComments(cloned.user_comments);

	return cloned;
}

/**
 * Anonymizes an order return object according to GDPR/RODO guidelines for AI tools and MCP.
 * Preserves admin_comments, extra_fields, and custom_extra_fields untouched.
 */
export function anonymizeOrderReturn(ret: IBaseLinkerOrderReturn): IBaseLinkerOrderReturn {
	const cloned: IBaseLinkerOrderReturn = { ...ret };

	if (cloned.delivery_fullname) cloned.delivery_fullname = maskFullName(cloned.delivery_fullname);
	if (cloned.email) cloned.email = maskEmail(cloned.email);
	if (cloned.phone) cloned.phone = maskPhone(cloned.phone);
	if (cloned.user_login) cloned.user_login = maskLogin(cloned.user_login);
	if (cloned.delivery_address) cloned.delivery_address = maskAddress(cloned.delivery_address);

	if (cloned.order_return_account_number) {
		cloned.order_return_account_number = maskBankAccount(cloned.order_return_account_number);
	}
	if (cloned.order_return_iban) {
		cloned.order_return_iban = maskBankAccount(cloned.order_return_iban);
	}
	if (cloned.order_return_swift) {
		cloned.order_return_swift = maskSwift(cloned.order_return_swift);
	}

	return cloned;
}

/**
 * Anonymizes a CRM client or client details object.
 * Preserves notes and custom_extra_fields untouched.
 */
export function anonymizeCrmClient<T extends IBaseLinkerCrmClient>(client: T): T {
	const cloned: T = { ...client };

	if (cloned.login) cloned.login = maskLogin(cloned.login);
	if (cloned.email) cloned.email = maskEmail(cloned.email);
	if (cloned.phone) cloned.phone = maskPhone(cloned.phone);

	if (cloned.delivery_fullname) cloned.delivery_fullname = maskFullName(cloned.delivery_fullname);
	if (cloned.delivery_address) cloned.delivery_address = maskAddress(cloned.delivery_address);

	if (cloned.invoice_fullname) cloned.invoice_fullname = maskFullName(cloned.invoice_fullname);
	if (cloned.invoice_address) cloned.invoice_address = maskAddress(cloned.invoice_address);
	if (cloned.invoice_tax_id) cloned.invoice_tax_id = maskNip(cloned.invoice_tax_id);

	return cloned;
}
