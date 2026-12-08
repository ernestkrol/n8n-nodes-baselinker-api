import { describe, it } from 'node:test';
import assert from 'node:assert';
import {
	INodeParameters,
	INodeProperties,
	INodePropertyOptions,
	NodeHelpers,
} from 'n8n-workflow';
import { BaseLinker } from '../nodes/BaseLinker/BaseLinker.node';

const GLOBAL_PARAMS = new Set([
	'resource',
	'operation',
	'returnSampleData',
	'anonymizeCustomerData',
]);

function getResourcesAndOperations(properties: INodeProperties[]) {
	const resourceProp = properties.find((p) => p.name === 'resource');
	assert.ok(resourceProp && Array.isArray(resourceProp.options), 'Node must define resource options');

	const result: Array<{ resource: string; operations: string[] }> = [];

	for (const resOpt of resourceProp.options as INodePropertyOptions[]) {
		const resource = String(resOpt.value);
		const opProps = properties.filter(
			(p) =>
				p.name === 'operation' &&
				Array.isArray(p.displayOptions?.show?.resource) &&
				p.displayOptions!.show!.resource.includes(resource),
		);
		const operations = opProps.flatMap((p) =>
			((p.options as INodePropertyOptions[]) || []).map((o) => String(o.value)),
		);
		result.push({ resource, operations });
	}

	return result;
}

function getOperationScopedProperties(
	properties: INodeProperties[],
	resource: string,
	operation: string,
): INodeProperties[] {
	return properties.filter((p) => {
		if (GLOBAL_PARAMS.has(p.name)) return false;
		const show = p.displayOptions?.show;
		if (!show) return false;
		const resMatch = !show.resource || show.resource.includes(resource);
		const opMatch = !show.operation || show.operation.includes(operation);
		return resMatch && opMatch && Boolean(show.resource || show.operation);
	});
}

describe('BaseLinker Node Description & displayOptions Validation', () => {
	const node = new BaseLinker();
	const properties = node.description.properties;
	const resourceGroups = getResourcesAndOperations(properties);

	it('should define every displayOptions dependency for all resources and operations', () => {
		const failures: string[] = [];

		for (const { resource, operations } of resourceGroups) {
			for (const operation of operations) {
				const scopedProps = getOperationScopedProperties(properties, resource, operation);
				const definedNames = new Set(scopedProps.map((p) => p.name));

				for (const prop of scopedProps) {
					for (const section of ['show', 'hide'] as const) {
						const rules = prop.displayOptions?.[section];
						if (!rules) continue;
						for (const depName of Object.keys(rules)) {
							if (GLOBAL_PARAMS.has(depName)) continue;
							if (!definedNames.has(depName)) {
								failures.push(
									`${resource}.${operation} -> property "${prop.name}" references missing ${section} dependency "${depName}"`,
								);
							}
						}
					}
				}
			}
		}

		assert.deepStrictEqual(failures, [], `Found broken displayOptions dependencies:\n${failures.join('\n')}`);
	});

	it('should resolve and display fields via n8n NodeHelpers for every parameterized operation without duplicate visible names', () => {
		const hiddenOps: string[] = [];
		const duplicateVisibleNames: string[] = [];

		for (const { resource, operations } of resourceGroups) {
			for (const operation of operations) {
				const scopedProps = getOperationScopedProperties(properties, resource, operation);
				if (scopedProps.length === 0) continue;

				const resolved = NodeHelpers.getNodeParameters(
					properties,
					{ resource, operation },
					true,
					false,
					null,
					node.description,
				);
				assert.ok(resolved, `NodeHelpers.getNodeParameters returned null for ${resource}.${operation}`);

				const displayed = scopedProps.filter((p) =>
					NodeHelpers.displayParameter(resolved, p, null, node.description),
				);

				if (displayed.length === 0) {
					hiddenOps.push(`${resource}.${operation} (0/${scopedProps.length} fields displayed)`);
				}

				const seen = new Set<string>();
				for (const p of displayed) {
					if (seen.has(p.name)) {
						duplicateVisibleNames.push(`${resource}.${operation} -> duplicate visible property "${p.name}"`);
					}
					seen.add(p.name);
				}
			}
		}

		assert.deepStrictEqual(hiddenOps, [], `Operations with all fields hidden by default:\n${hiddenOps.join('\n')}`);
		assert.deepStrictEqual(
			duplicateVisibleNames,
			[],
			`Operations with duplicate simultaneously visible properties:\n${duplicateVisibleNames.join('\n')}`,
		);
	});

	it('should display fields and JSON mode properly for all 16 core Product Catalog operations', () => {
		const coreOperations: Array<{ op: string; expectedField: string }> = [
			{ op: 'getInventoryProductsList', expectedField: 'inventory_id' },
			{ op: 'getInventoryProductsData', expectedField: 'inventory_id' },
			{ op: 'getInventoryProductsStock', expectedField: 'inventory_id' },
			{ op: 'getInventoryProductsPrices', expectedField: 'inventory_id' },
			{ op: 'getInventoryProductLogs', expectedField: 'product_id' },
			{ op: 'addInventory', expectedField: 'name' },
			{ op: 'addInventoryWarehouse', expectedField: 'name' },
			{ op: 'updateInventoryProductsStock', expectedField: 'inventory_id' },
			{ op: 'updateInventoryProductsPrices', expectedField: 'inventory_id' },
			{ op: 'addInventoryProduct', expectedField: 'inventory_id' },
			{ op: 'addInventoryCategory', expectedField: 'inventory_id' },
			{ op: 'addInventoryManufacturer', expectedField: 'manufacturer_name' },
			{ op: 'addInventoryPriceGroup', expectedField: 'name' },
			{ op: 'addInventoryTag', expectedField: 'name' },
			{ op: 'getSyncLogList', expectedField: 'source' },
			{ op: 'addInventoryPromotion', expectedField: 'promotionDefinitionJson' },
		];

		for (const { op, expectedField } of coreOperations) {
			// Default mode ('fields')
			const fieldsResolved = NodeHelpers.getNodeParameters(
				properties,
				{ resource: 'productCatalog', operation: op },
				true,
				false,
				null,
				node.description,
			) as INodeParameters;

			assert.strictEqual(
				fieldsResolved.parameterMode,
				'fields',
				`productCatalog.${op} should default parameterMode to "fields"`,
			);
			assert.ok(
				expectedField in fieldsResolved,
				`productCatalog.${op} should expose "${expectedField}" in fields mode`,
			);
			assert.ok(
				!('parametersJson' in fieldsResolved),
				`productCatalog.${op} should hide "parametersJson" in fields mode`,
			);

			// Raw JSON mode ('json')
			const jsonResolved = NodeHelpers.getNodeParameters(
				properties,
				{ resource: 'productCatalog', operation: op, parameterMode: 'json' },
				true,
				false,
				null,
				node.description,
			) as INodeParameters;

			assert.strictEqual(jsonResolved.parameterMode, 'json');
			assert.ok(
				typeof jsonResolved.parametersJson === 'string' && jsonResolved.parametersJson.length > 0,
				`productCatalog.${op} should expose default "parametersJson" in json mode`,
			);
			assert.doesNotThrow(
				() => JSON.parse(jsonResolved.parametersJson as string),
				`productCatalog.${op} default parametersJson must be valid JSON`,
			);
			assert.ok(
				!(expectedField in jsonResolved),
				`productCatalog.${op} should hide "${expectedField}" in json mode`,
			);
		}
	});

	it('should display Courier Shipments fieldsUi/packagesUi properly for createPackage, getPricePackage, and getCourierServices', () => {
		const ops: Array<{ op: string; modeParam: string; jsonParam: string }> = [
			{ op: 'createPackage', modeParam: 'createPackageMode', jsonParam: 'createPackageJson' },
			{ op: 'getPricePackage', modeParam: 'getPricePackageMode', jsonParam: 'getPricePackageJson' },
			{ op: 'getCourierServices', modeParam: 'getCourierServicesMode', jsonParam: 'getCourierServicesJson' },
		];

		for (const { op, modeParam, jsonParam } of ops) {
			const fieldsResolved = NodeHelpers.getNodeParameters(
				properties,
				{
					resource: 'courierShipments',
					operation: op,
					// Ensure stale mode from another operation does not hide this operation's fields
					createPackageMode: op === 'createPackage' ? 'fields' : 'json',
				},
				true,
				false,
				null,
				node.description,
			) as INodeParameters;

			assert.strictEqual(fieldsResolved[modeParam], 'fields');
			for (const field of ['fieldsUi', 'fieldsJson', 'packagesUi', 'packagesJson']) {
				assert.ok(
					field in fieldsResolved,
					`courierShipments.${op} should display "${field}" in fields mode`,
				);
			}
			assert.ok(!(jsonParam in fieldsResolved), `courierShipments.${op} should hide "${jsonParam}" in fields mode`);

			const jsonResolved = NodeHelpers.getNodeParameters(
				properties,
				{ resource: 'courierShipments', operation: op, [modeParam]: 'json' },
				true,
				false,
				null,
				node.description,
			) as INodeParameters;

			assert.ok(jsonParam in jsonResolved, `courierShipments.${op} should display "${jsonParam}" in json mode`);
			for (const field of ['fieldsUi', 'fieldsJson', 'packagesUi', 'packagesJson']) {
				assert.ok(
					!(field in jsonResolved),
					`courierShipments.${op} should hide "${field}" in json mode`,
				);
			}
		}
	});

	it('should implement every loadOptionsMethod referenced in node properties', () => {
		const implemented = new Set(Object.keys(node.methods.loadOptions));
		const missing: string[] = [];

		const inspect = (prop: INodeProperties, pathLabel: string) => {
			const method = prop.typeOptions?.loadOptionsMethod;
			if (method && !implemented.has(method)) {
				missing.push(`${pathLabel}.${prop.name} -> ${method}`);
			}
			if (Array.isArray(prop.options)) {
				for (const opt of prop.options as any[]) {
					if (Array.isArray(opt.values)) {
						for (const child of opt.values) {
							inspect(child, `${pathLabel}.${prop.name}.${opt.name}`);
						}
					} else if (opt.type) {
						inspect(opt, `${pathLabel}.${prop.name}`);
					}
				}
			}
		};

		for (const prop of properties) {
			inspect(prop, prop.name);
		}

		assert.deepStrictEqual(missing, [], `Missing loadOptions methods:\n${missing.join('\n')}`);
	});

	it('should have valid JSON defaults for all json-typed properties', () => {
		const invalid: string[] = [];

		for (const prop of properties) {
			if (prop.type === 'json' && typeof prop.default === 'string' && prop.default.trim() !== '') {
				try {
					JSON.parse(prop.default);
				} catch (err: any) {
					invalid.push(
						`${prop.name} (${JSON.stringify(prop.displayOptions?.show || {})}): ${err.message}`,
					);
				}
			}
		}

		assert.deepStrictEqual(invalid, [], `Invalid default JSON strings:\n${invalid.join('\n')}`);
	});
});
