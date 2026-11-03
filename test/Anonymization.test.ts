import { describe, it } from 'node:test';
import assert from 'node:assert';
import { BaseLinker } from '../nodes/BaseLinker/BaseLinker.node';
import {
	maskFullName,
	maskEmail,
	maskPhone,
	maskLogin,
	maskAddress,
	maskNip,
	maskBankAccount,
	maskSwift,
	scrubUserComments,
	anonymizeOrder,
	anonymizeOrderReturn,
	anonymizeCrmClient,
} from '../nodes/BaseLinker/Helpers/Anonymizer';
import { SAMPLE_BASELINKER_ORDER, SAMPLE_BASELINKER_ORDER_RETURN, SAMPLE_BASELINKER_CRM_CLIENT } from '../nodes/BaseLinker/Samples/SampleData';
import { IBaseLinkerOrder } from '../nodes/BaseLinker/Orders/OrdersInterface';
import { IBaseLinkerOrderReturn } from '../nodes/BaseLinker/OrderReturns/OrderReturnsInterface';
import { IBaseLinkerCrmClient } from '../nodes/BaseLinker/Crm/CrmInterface';

function createMockContext(options: {
	resource: string;
	operation: string;
	params?: Record<string, any>;
	mockResponse?: any;
}) {
	const capturedCalls: Array<{ method: string; parameters: any }> = [];

	const context = {
		getNode: () => ({ name: 'baseLinkerMock' }),
		getCredentials: async () => ({ token: 'mock-token' }),
		getInputData: () => [{ json: {} }],
		continueOnFail: () => false,
		getNodeParameter: (paramName: string, _index?: number, defaultValue?: any) => {
			if (paramName === 'resource') return options.resource;
			if (paramName === 'operation') return options.operation;
			if (options.params && options.params[paramName] !== undefined) {
				return options.params[paramName];
			}
			return defaultValue;
		},
		helpers: {
			httpRequest: async (reqOptions: any) => {
				const bodyStr = reqOptions.body.toString();
				const params = new URLSearchParams(bodyStr);
				const method = params.get('method') || '';
				const parameters = JSON.parse(params.get('parameters') || '{}');

				capturedCalls.push({ method, parameters });
				return options.mockResponse || { status: 'SUCCESS' };
			},
		},
	};

	return { context: context as any, capturedCalls };
}

describe('Anonymizer Helper Functions', () => {
	it('should mask full names properly', () => {
		assert.strictEqual(maskFullName('Jan Kowalski'), 'J** K*******');
		assert.strictEqual(maskFullName('Anna Maria Nowak'), 'A*** M**** N****');
		assert.strictEqual(maskFullName('Al'), 'A*');
		assert.strictEqual(maskFullName('A'), 'A');
		assert.strictEqual(maskFullName(''), '');
		assert.strictEqual(maskFullName(undefined), '');
	});

	it('should mask email addresses while preserving recognizable domain and extremities', () => {
		assert.strictEqual(maskEmail('jan.kowalski@example.com'), 'j***i@e***.com');
		assert.strictEqual(maskEmail('ab@domain.pl'), 'a*@d***.pl');
		assert.strictEqual(maskEmail('a@b.com'), '*@b***.com');
		assert.strictEqual(maskEmail('invalid-email'), '***');
		assert.strictEqual(maskEmail(''), '');
		assert.strictEqual(maskEmail(undefined), '');
	});

	it('should mask phone numbers preserving prefix and last 3 digits', () => {
		assert.strictEqual(maskPhone('+48123456789'), '+48 *** *** 789');
		assert.strictEqual(maskPhone('+48 123 456 789'), '+48 *** *** 789');
		assert.strictEqual(maskPhone('123456789'), '*** *** 789');
		assert.strictEqual(maskPhone('12'), '***');
		assert.strictEqual(maskPhone(''), '');
		assert.strictEqual(maskPhone(undefined), '');
	});

	it('should mask logins properly', () => {
		assert.strictEqual(maskLogin('jan_kowalski'), 'j***i');
		assert.strictEqual(maskLogin('ab'), 'a*');
		assert.strictEqual(maskLogin('a'), '*');
		assert.strictEqual(maskLogin(''), '');
	});

	it('should mask street addresses to [MASKED]', () => {
		assert.strictEqual(maskAddress('ul. Kwiatowa 12/4'), '[MASKED]');
		assert.strictEqual(maskAddress('Aleje Jerozolimskie 100 m. 5'), '[MASKED]');
		assert.strictEqual(maskAddress(''), '');
		assert.strictEqual(maskAddress(undefined), '');
	});

	it('should mask NIP keeping last 4 digits', () => {
		assert.strictEqual(maskNip('1234567890'), '******7890');
		assert.strictEqual(maskNip('123-456-78-90'), '******7890');
		assert.strictEqual(maskNip('123'), '***');
		assert.strictEqual(maskNip(''), '');
	});

	it('should mask bank accounts with prefix and last 4 digits', () => {
		assert.strictEqual(
			maskBankAccount('PL12345678901234567890123456'),
			'PL** **** **** **** 3456',
		);
		assert.strictEqual(
			maskBankAccount('12345678901234567890123456'),
			'** **** **** **** 3456',
		);
		assert.strictEqual(
			maskBankAccount('12 3456 7890 1234 5678 9012 3456'),
			'** **** **** **** 3456',
		);
		assert.strictEqual(maskBankAccount('12'), '***');
		assert.strictEqual(maskBankAccount(''), '');
	});

	it('should mask SWIFT to [MASKED_SWIFT]', () => {
		assert.strictEqual(maskSwift('BOPLPLPW'), '[MASKED_SWIFT]');
		assert.strictEqual(maskSwift(''), '');
	});

	it('should scrub unformatted PII from user comments', () => {
		const comment =
			'Proszę dzwonić pod 600123456, mail janek@poczta.pl, zwrot na konto PL12345678901234567890123456. Kod do klatki 1234.';
		const scrubbed = scrubUserComments(comment);
		assert.ok(!scrubbed.includes('600123456'));
		assert.ok(!scrubbed.includes('janek@poczta.pl'));
		assert.ok(!scrubbed.includes('PL12345678901234567890123456'));
		assert.ok(scrubbed.includes('[PHONE]'));
		assert.ok(scrubbed.includes('[EMAIL]'));
		assert.ok(scrubbed.includes('[ACCOUNT]'));
		assert.ok(scrubbed.includes('Kod do klatki 1234.'));
	});
});

describe('Anonymize Order, OrderReturn, and CrmClient Objects', () => {
	it('should anonymize order while leaving admin_comments, extra_fields and city untouched', () => {
		const order: IBaseLinkerOrder = {
			...SAMPLE_BASELINKER_ORDER,
			admin_comments: 'Notatka wewnetrzna sklepu: pilne!',
			extra_field_1: 'Wskazowka magazynowa',
			custom_extra_fields: { '101': 'Segment B2B' },
		};

		const anonymized = anonymizeOrder(order);

		// Masked fields
		assert.strictEqual(anonymized.delivery_fullname, 'J** K*******');
		assert.strictEqual(anonymized.email, 'j***i@e***.com');
		assert.strictEqual(anonymized.phone, '+48 *** *** 789');
		assert.strictEqual(anonymized.user_login, 'j***i');
		assert.strictEqual(anonymized.delivery_address, '[MASKED]');
		assert.strictEqual(anonymized.invoice_fullname, 'A*** S** z o***');
		assert.strictEqual(anonymized.invoice_address, '[MASKED]');
		assert.strictEqual(anonymized.invoice_nip, '******7890');

		// Untouched fields
		assert.strictEqual(anonymized.delivery_city, 'Warszawa');
		assert.strictEqual(anonymized.delivery_postcode, '00-001');
		assert.strictEqual(anonymized.delivery_point_id, 'WAW01M');
		assert.strictEqual(anonymized.admin_comments, 'Notatka wewnetrzna sklepu: pilne!');
		assert.strictEqual(anonymized.extra_field_1, 'Wskazowka magazynowa');
		assert.deepStrictEqual(anonymized.custom_extra_fields, { '101': 'Segment B2B' });
		assert.strictEqual(anonymized.order_id, 8765432);
	});

	it('should anonymize order return while keeping admin_comments and extra_fields untouched', () => {
		const ret: IBaseLinkerOrderReturn = {
			...SAMPLE_BASELINKER_ORDER_RETURN,
			order_return_account_number: '12345678901234567890123456',
			order_return_iban: 'PL12345678901234567890123456',
			order_return_swift: 'BOPLPLPW',
			admin_comments: 'Paczka sprawdzona przez magazyn',
			custom_extra_fields: { '201': 'Status weryfikacji OK' },
		};

		const anonymized = anonymizeOrderReturn(ret);

		// Masked fields
		assert.strictEqual(anonymized.delivery_fullname, 'J** K*******');
		assert.strictEqual(anonymized.email, 'j***i@e***.com');
		assert.strictEqual(anonymized.phone, '+48 *** *** 789');
		assert.strictEqual(anonymized.order_return_account_number, '** **** **** **** 3456');
		assert.strictEqual(anonymized.order_return_iban, 'PL** **** **** **** 3456');
		assert.strictEqual(anonymized.order_return_swift, '[MASKED_SWIFT]');

		// Untouched fields
		assert.strictEqual(anonymized.admin_comments, 'Paczka sprawdzona przez magazyn');
		assert.deepStrictEqual(anonymized.custom_extra_fields, { '201': 'Status weryfikacji OK' });
		assert.strictEqual(anonymized.return_id, 201);
	});

	it('should anonymize CRM client while keeping notes and custom_extra_fields untouched', () => {
		const client: IBaseLinkerCrmClient = {
			crm_client_id: 701,
			status_id: 1,
			star: 5,
			login: 'jan_kowalski',
			phone: '+48123456789',
			email: 'jan.kowalski@example.com',
			contractor_id: 10,
			invoice_company: 'ACME Sp. z o.o.',
			invoice_fullname: 'Jan Kowalski',
			invoice_address: 'ul. Kwiatowa 12/4',
			invoice_postcode: '00-001',
			invoice_city: 'Warszawa',
			invoice_state: 'Mazowieckie',
			invoice_country_code: 'PL',
			invoice_tax_id: '1234567890',
			delivery_company: 'ACME Sp. z o.o.',
			delivery_fullname: 'Jan Kowalski',
			delivery_address: 'ul. Kwiatowa 12/4',
			delivery_postcode: '00-001',
			delivery_city: 'Warszawa',
			delivery_state: 'Mazowieckie',
			delivery_country_code: 'PL',
		};

		const anonymized = anonymizeCrmClient(client);

		assert.strictEqual(anonymized.login, 'j***i');
		assert.strictEqual(anonymized.email, 'j***i@e***.com');
		assert.strictEqual(anonymized.phone, '+48 *** *** 789');
		assert.strictEqual(anonymized.delivery_fullname, 'J** K*******');
		assert.strictEqual(anonymized.delivery_address, '[MASKED]');
		assert.strictEqual(anonymized.delivery_city, 'Warszawa');
		assert.strictEqual(anonymized.delivery_postcode, '00-001');
		assert.strictEqual(anonymized.invoice_fullname, 'J** K*******');
		assert.strictEqual(anonymized.invoice_address, '[MASKED]');
		assert.strictEqual(anonymized.invoice_tax_id, '******7890');
		assert.strictEqual(anonymized.invoice_company, 'ACME Sp. z o.o.');
	});
});

describe('Node Execution with anonymizeCustomerData', () => {
	const node = new BaseLinker();

	it('should declare anonymizeCustomerData in node description', () => {
		const prop = node.description.properties.find((p) => p.name === 'anonymizeCustomerData');
		assert.ok(prop, 'anonymizeCustomerData property must exist');
		assert.strictEqual(prop.type, 'boolean');
		assert.strictEqual(prop.default, false);
		assert.deepStrictEqual(prop.displayOptions?.show?.resource, ['orders', 'orderReturns', 'crm']);
	});

	it('should anonymize sample orders when returnSampleData: true and anonymizeCustomerData: true', async () => {
		const { context } = createMockContext({
			resource: 'orders',
			operation: 'getOrders',
			params: {
				returnSampleData: true,
				anonymizeCustomerData: true,
			},
		});

		const result = await node.execute.call(context);
		assert.strictEqual(result.length, 1);
		const firstOrder = result[0][0].json as Record<string, any>;
		assert.strictEqual(firstOrder.delivery_fullname, 'J** K*******');
		assert.strictEqual(firstOrder.email, 'j***i@e***.com');
		assert.strictEqual(firstOrder.delivery_address, '[MASKED]');
		assert.strictEqual(firstOrder.delivery_city, 'Warszawa');
	});

	it('should NOT anonymize sample orders when anonymizeCustomerData: false', async () => {
		const { context } = createMockContext({
			resource: 'orders',
			operation: 'getOrders',
			params: {
				returnSampleData: true,
				anonymizeCustomerData: false,
			},
		});

		const result = await node.execute.call(context);
		assert.strictEqual(result.length, 1);
		const firstOrder = result[0][0].json as Record<string, any>;
		assert.strictEqual(firstOrder.delivery_fullname, 'Jan Kowalski');
		assert.strictEqual(firstOrder.email, 'jan.kowalski@example.com');
		assert.strictEqual(firstOrder.delivery_address, 'ul. Kwiatowa 12/4');
	});

	it('should anonymize live getOrders results', async () => {
		const mockOrders = [
			{
				order_id: 112233,
				delivery_fullname: 'Piotr Zielinski',
				email: 'piotr.zielinski@example.com',
				phone: '+48987654321',
				delivery_address: 'ul. Dluga 5',
				delivery_city: 'Gdansk',
			},
		];

		const { context } = createMockContext({
			resource: 'orders',
			operation: 'getOrders',
			params: {
				anonymizeCustomerData: true,
				parameterInputMode: 'fields',
				returnAll: false,
				limit: 10,
			},
			mockResponse: { status: 'SUCCESS', orders: mockOrders },
		});

		const result = await node.execute.call(context);
		assert.strictEqual(result[0].length, 1);
		const order = result[0][0].json as Record<string, any>;
		assert.strictEqual(order.delivery_fullname, 'P**** Z********');
		assert.strictEqual(order.email, 'p***i@e***.com');
		assert.strictEqual(order.phone, '+48 *** *** 321');
		assert.strictEqual(order.delivery_address, '[MASKED]');
		assert.strictEqual(order.delivery_city, 'Gdansk');
	});

	it('should anonymize getOrdersByEmail and getOrdersByPhone', async () => {
		const { context: emailContext } = createMockContext({
			resource: 'orders',
			operation: 'getOrdersByEmail',
			params: {
				orderByEmail: 'klient@domena.pl',
				anonymizeCustomerData: true,
			},
			mockResponse: {
				status: 'SUCCESS',
				orders: [{ order_id: 5544, date_add: 1700000000 }],
			},
		});

		const emailResult = await node.execute.call(emailContext);
		assert.strictEqual(emailResult[0].length, 1);
		assert.strictEqual(emailResult[0][0].json.email, 'k***t@d***.pl');
		assert.strictEqual(emailResult[0][0].json.order_id, 5544);

		const { context: phoneContext } = createMockContext({
			resource: 'orders',
			operation: 'getOrdersByPhone',
			params: {
				orderByPhone: '+48600700800',
				anonymizeCustomerData: true,
			},
			mockResponse: {
				status: 'SUCCESS',
				orders: [{ order_id: 5545, date_add: 1700000000 }],
			},
		});

		const phoneResult = await node.execute.call(phoneContext);
		assert.strictEqual(phoneResult[0].length, 1);
		assert.strictEqual(phoneResult[0][0].json.phone, '+48 *** *** 800');
		assert.strictEqual(phoneResult[0][0].json.order_id, 5545);
	});

	it('should anonymize live getOrderReturns results', async () => {
		const mockReturns = [
			{
				return_id: 9911,
				delivery_fullname: 'Adam Mickiewicz',
				email: 'adam@wieszcz.pl',
				order_return_account_number: '12345678901234567890123456',
				delivery_city: 'Wilno',
			},
		];

		const { context } = createMockContext({
			resource: 'orderReturns',
			operation: 'getOrderReturns',
			params: {
				anonymizeCustomerData: true,
				parameterMode: 'fields',
				returnAll: false,
				limit: 10,
			},
			mockResponse: { status: 'SUCCESS', returns: mockReturns },
		});

		const result = await node.execute.call(context);
		assert.strictEqual(result[0].length, 1);
		const ret = result[0][0].json as Record<string, any>;
		assert.strictEqual(ret.delivery_fullname, 'A*** M*********');
		assert.strictEqual(ret.email, 'a***m@w***.pl');
		assert.strictEqual(ret.order_return_account_number, '** **** **** **** 3456');
		assert.strictEqual(ret.delivery_city, 'Wilno');
	});

	it('should anonymize live getCrmClients results', async () => {
		const mockClients = [
			{
				crm_client_id: 501,
				delivery_fullname: 'Marek Nowak',
				email: 'marek@nowak.pl',
				phone: '+48500600700',
				delivery_address: 'ul. Krakowska 1',
				delivery_city: 'Krakow',
			},
		];

		const { context } = createMockContext({
			resource: 'crm',
			operation: 'getCrmClients',
			params: {
				anonymizeCustomerData: true,
				parameterMode: 'fields',
				returnAll: false,
				limit: 10,
			},
			mockResponse: { status: 'SUCCESS', clients: mockClients },
		});

		const result = await node.execute.call(context);
		assert.strictEqual(result[0].length, 1);
		const client = result[0][0].json as Record<string, any>;
		assert.strictEqual(client.delivery_fullname, 'M**** N****');
		assert.strictEqual(client.email, 'm***k@n***.pl');
		assert.strictEqual(client.phone, '+48 *** *** 700');
		assert.strictEqual(client.delivery_address, '[MASKED]');
		assert.strictEqual(client.delivery_city, 'Krakow');
	});

	it('should anonymize getCrmClientData results', async () => {
		const mockClientData = {
			status: 'SUCCESS',
			crm_client_id: 501,
			delivery_fullname: 'Marek Nowak',
			email: 'marek@nowak.pl',
			phone: '+48500600700',
			delivery_address: 'ul. Krakowska 1',
			notes: 'Wazny klient - nie ruszac notatki',
		};

		const { context } = createMockContext({
			resource: 'crm',
			operation: 'getCrmClientData',
			params: {
				crm_client_id: 501,
				anonymizeCustomerData: true,
			},
			mockResponse: mockClientData,
		});

		const result = await node.execute.call(context);
		assert.strictEqual(result[0].length, 1);
		const client = result[0][0].json as Record<string, any>;
		assert.strictEqual(client.delivery_fullname, 'M**** N****');
		assert.strictEqual(client.email, 'm***k@n***.pl');
		assert.strictEqual(client.delivery_address, '[MASKED]');
		assert.strictEqual(client.notes, 'Wazny klient - nie ruszac notatki');
	});
});
