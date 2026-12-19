export function validateJsonSchema(
  data: unknown,
  schema: Record<string, unknown>,
  path = '$'
): string[] {
  const errors: string[] = [];
  if (!schema || typeof schema !== 'object') return errors;

  const expectedType = schema.type;
  if (typeof expectedType === 'string') {
    const actualType =
      data === null
        ? 'null'
        : Array.isArray(data)
          ? 'array'
          : typeof data;

    if (expectedType === 'integer') {
      if (typeof data !== 'number' || !Number.isInteger(data)) {
        errors.push(`${path}: expected integer, got ${actualType}`);
        return errors;
      }
    } else if (expectedType !== actualType) {
      errors.push(`${path}: expected ${expectedType}, got ${actualType}`);
      return errors;
    }
  }

  if (Array.isArray(schema.enum) && !schema.enum.includes(data)) {
    errors.push(`${path}: value ${JSON.stringify(data)} not in enum`);
  }

  if (typeof data === 'string') {
    if (typeof schema.minLength === 'number' && data.length < schema.minLength) {
      errors.push(`${path}: string length < minLength (${schema.minLength})`);
    }
    if (typeof schema.maxLength === 'number' && data.length > schema.maxLength) {
      errors.push(`${path}: string length > maxLength (${schema.maxLength})`);
    }
    if (typeof schema.pattern === 'string') {
      const re = new RegExp(schema.pattern);
      if (!re.test(data)) {
        errors.push(`${path}: string does not match pattern /${schema.pattern}/`);
      }
    }
  }

  if (typeof data === 'number') {
    if (typeof schema.minimum === 'number' && data < schema.minimum) {
      errors.push(`${path}: ${data} < minimum (${schema.minimum})`);
    }
    if (typeof schema.maximum === 'number' && data > schema.maximum) {
      errors.push(`${path}: ${data} > maximum (${schema.maximum})`);
    }
  }

  if (Array.isArray(data) && schema.items && typeof schema.items === 'object') {
    const itemSchema = schema.items as Record<string, unknown>;
    data.forEach((item, idx) => {
      errors.push(...validateJsonSchema(item, itemSchema, `${path}[${idx}]`));
    });
  }

  if (data && typeof data === 'object' && !Array.isArray(data)) {
    const obj = data as Record<string, unknown>;
    if (Array.isArray(schema.required)) {
      for (const reqKey of schema.required) {
        if (typeof reqKey === 'string' && !(reqKey in obj)) {
          errors.push(`${path}.${reqKey}: missing required property`);
        }
      }
    }
    if (schema.properties && typeof schema.properties === 'object') {
      const props = schema.properties as Record<string, Record<string, unknown>>;
      for (const [k, propSchema] of Object.entries(props)) {
        if (k in obj) {
          errors.push(...validateJsonSchema(obj[k], propSchema, `${path}.${k}`));
        }
      }
    }
  }

  return errors;
}
