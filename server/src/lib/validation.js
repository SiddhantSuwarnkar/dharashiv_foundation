const { HttpError } = require("./errors");

function requiredText(value, field, max = 5000) {
  if (typeof value !== "string" || !value.trim() || value.trim().length > max) {
    throw new HttpError(400, "invalid_input", `${field} is required and must be at most ${max} characters.`);
  }
  return value.trim();
}

function optionalText(value, field, max = 5000) {
  if (value === undefined || value === null || value === "") return null;
  if (typeof value !== "string" || value.trim().length > max) {
    throw new HttpError(400, "invalid_input", `${field} must be at most ${max} characters.`);
  }
  return value.trim() || null;
}

function uuid(value, field = "id") {
  if (typeof value !== "string" || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value)) {
    throw new HttpError(400, "invalid_id", `${field} must be a valid UUID.`);
  }
  return value;
}

function pagination(query) {
  const pageValue = query.page === undefined ? "1" : query.page;
  const limitValue = query.limit === undefined ? "20" : query.limit;
  if (typeof pageValue !== "string" || !/^\d+$/.test(pageValue) ||
      typeof limitValue !== "string" || !/^\d+$/.test(limitValue)) {
    throw new HttpError(400, "invalid_pagination", "page and limit must be positive integers.");
  }
  const page = Number(pageValue);
  const limit = Number(limitValue);
  const offset = (page - 1) * limit;
  if (!Number.isSafeInteger(page) || page < 1 || !Number.isInteger(limit) || limit < 1 || limit > 100 ||
      !Number.isSafeInteger(offset)) {
    throw new HttpError(400, "invalid_pagination", "page must be positive and limit must be between 1 and 100.");
  }
  return { page, limit, offset };
}

function queryText(query, field, max = 100) {
  const value = query[field];
  if (value === undefined) return "";
  if (typeof value !== "string" || value.trim().length > max) {
    throw new HttpError(400, "invalid_query", `${field} must be a string of at most ${max} characters.`);
  }
  return value.trim();
}

function queryFilter(query, field, allowedValues) {
  const value = queryText(query, field, 50);
  if (!value) return "";
  if (!allowedValues.has(value)) {
    throw new HttpError(400, "invalid_query", `Select a valid ${field} filter.`);
  }
  return value;
}

function sortOrder(query, allowedColumns, defaultSort, defaultOrder = "DESC") {
  const sort = queryText(query, "sort", 50) || defaultSort;
  const order = (queryText(query, "order", 4) || defaultOrder).toUpperCase();
  if (!Object.hasOwn(allowedColumns, sort) || !["ASC", "DESC"].includes(order)) {
    throw new HttpError(400, "invalid_sort", "Select a valid sort column and order.");
  }
  return { column: allowedColumns[sort], direction: order };
}

function paginated(rows, total, page, limit) {
  return {
    data: rows,
    pagination: { page, limit, total, totalPages: Math.ceil(total / limit) },
  };
}

module.exports = {
  paginated,
  pagination,
  queryFilter,
  queryText,
  requiredText,
  optionalText,
  sortOrder,
  uuid,
};
