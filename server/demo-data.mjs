const stamp = (daysAgo) => new Date(Date.now() - daysAgo * 86400000).toISOString();
const field = (name, label, type, extra = {}) => ({ name, label, type, updateable: !['Id', 'LastModifiedDate'].includes(name), queryable: true, calculated: false, nillable: true, ...extra });

export const demoApps = [
  { id: 'sales', label: 'Sales', objects: ['Account', 'Contact', 'Lead'] },
  { id: 'service', label: 'Service', objects: ['Account', 'Contact'] },
  { id: 'operations', label: 'Operations', objects: ['Account', 'Contact', 'Lead'] },
];
export const demoObjectCatalog = [
  { name: 'Account', label: 'Accounts', keyPrefix: '001', queryable: true, updateable: true, custom: false },
  { name: 'Contact', label: 'Contacts', keyPrefix: '003', queryable: true, updateable: true, custom: false },
  { name: 'Lead', label: 'Leads', keyPrefix: '00Q', queryable: true, updateable: true, custom: false },
];

export const demoDescriptions = {
  Account: { name: 'Account', label: 'Account', updateable: true, queryable: true, fields: [
    field('Id', 'Account ID', 'id', { updateable: false, nillable: false }),
    field('Name', 'Account Name', 'string', { nillable: false, length: 255 }),
    field('Industry', 'Industry', 'picklist', { picklistValues: ['Technology', 'Manufacturing', 'Finance', 'Healthcare', 'Retail', 'Energy', 'Education', 'Other'] }),
    field('Type', 'Type', 'picklist', { picklistValues: ['Prospect', 'Customer', 'Partner', 'Other'] }),
    field('Phone', 'Phone', 'phone', { length: 40 }), field('Website', 'Website', 'url', { length: 255 }),
    field('BillingStreet', 'Billing Street', 'textarea', { length: 255, helpText: 'Street and building details for the billing address.' }),
    field('BillingCity', 'Billing City', 'string', { length: 40 }), field('BillingState', 'Billing State/Province', 'string', { length: 80 }),
    field('BillingPostalCode', 'Billing ZIP/Postal Code', 'string', { length: 20 }), field('BillingCountry', 'Billing Country', 'string', { length: 80 }),
    field('NumberOfEmployees', 'Employees', 'int', { precision: 8, scale: 0 }), field('LastModifiedDate', 'Last Modified', 'datetime', { updateable: false, nillable: false }),
  ] },
  Contact: { name: 'Contact', label: 'Contact', updateable: true, queryable: true, fields: [
    field('Id', 'Contact ID', 'id', { updateable: false, nillable: false }), field('FirstName', 'First Name', 'string', { length: 40 }),
    field('LastName', 'Last Name', 'string', { nillable: false, length: 80 }), field('Title', 'Title', 'string', { length: 128 }),
    field('Email', 'Email', 'email', { length: 80 }), field('Phone', 'Phone', 'phone', { length: 40 }),
    field('MailingStreet', 'Mailing Street', 'textarea', { length: 255, helpText: 'Street and building details for the contact mailing address.' }),
    field('MailingCity', 'Mailing City', 'string', { length: 40 }), field('MailingPostalCode', 'Mailing ZIP/Postal Code', 'string', { length: 20 }),
    field('AccountId', 'Account', 'reference', { relationshipName: 'Account', referenceTo: ['Account'] }), field('LastModifiedDate', 'Last Modified', 'datetime', { updateable: false, nillable: false }),
  ] },
  Lead: { name: 'Lead', label: 'Lead', updateable: true, queryable: true, fields: [
    field('Id', 'Lead ID', 'id', { updateable: false, nillable: false }), field('FirstName', 'First Name', 'string', { length: 40 }),
    field('LastName', 'Last Name', 'string', { nillable: false, length: 80 }), field('Company', 'Company', 'string', { nillable: false, length: 255 }),
    field('Title', 'Title', 'string', { length: 128 }), field('Email', 'Email', 'email', { length: 80 }), field('Phone', 'Phone', 'phone', { length: 40 }),
    field('Street', 'Street', 'textarea', { length: 255, helpText: 'Street and building details for the lead mailing address.' }),
    field('City', 'City', 'string', { length: 40 }), field('PostalCode', 'ZIP/Postal Code', 'string', { length: 20 }),
    field('Country', 'Country', 'string', { length: 80 }), field('Status', 'Lead Status', 'picklist', { picklistValues: ['Open - Not Contacted', 'Working - Contacted', 'Qualified', 'Unqualified'] }),
    field('LastModifiedDate', 'Last Modified', 'datetime', { updateable: false, nillable: false }),
  ] },
};

const accountSeeds = [
  ['Northstar Components', 'Manufacturing', 'Customer', '+1 415 555 0101', '250 Market Street, Suite 900', 'San Francisco', 'CA', '94105', 830],
  ['Cedar Peak Logistics', 'Transportation', 'Prospect', '+1 206 555 0172', '1200 Harbor Avenue', 'Seattle', 'WA', '98101', 74],
  ['Meridian Field Services', 'Energy', 'Partner', '+1 512 555 0140', '400 Congress Avenue', 'Austin', 'TX', '78701', 212],
  ['Blue Orchard Retail Group', 'Retail', 'Customer', '+1 312 555 0115', '233 South Wacker Drive', 'Chicago', 'IL', '60606', 410],
  ['Atlas BioSystems', 'Healthcare', 'Prospect', '+1 617 555 0108', '88 Seaport Boulevard', 'Boston', 'MA', '02210', 96],
  ['Summit Ledger Partners', 'Finance', 'Customer', '+1 212 555 0182', '11 Times Square', 'New York', 'NY', '10036', 125],
  ['Harborlight Renewables', 'Energy', 'Prospect', '+1 503 555 0129', 'Not provided', 'Portland', 'OR', '97204', 37],
  ['Pioneer Cloud Works', 'Technology', 'Customer', '+1 650 555 0133', '1 Hacker Way', 'Menlo Park', 'CA', '94025', 680],
  ['Westbridge Learning', 'Education', 'Partner', '+1 303 555 0106', '1700 Lincoln Street', 'Denver', 'CO', '80203', 53],
  ['Juniper Home Collective', 'Retail', 'Prospect', '+1 404 555 0145', '85 Peachtree Street', 'Atlanta', 'GA', '30303', 18],
  ['Vertex Motion Labs', 'Manufacturing', 'Customer', '+1 408 555 0120', 'we', 'San Jose', 'CA', '95113', 142],
  ['Clearwater Public Works', 'Government', 'Prospect', '+1 813 555 0158', '601 East Kennedy Boulevard', 'Tampa', 'FL', '33602', 305],
];
const accountRows = accountSeeds.map(([Name, Industry, Type, Phone, BillingStreet, BillingCity, BillingState, BillingPostalCode, NumberOfEmployees], i) => ({
  Id: `001000000000${String(i + 1).padStart(3, '0')}AAA`, Name, Industry, Type, Phone, Website: `${Name.toLowerCase().replace(/[^a-z]/g, '')}.example`, BillingStreet, BillingCity, BillingState, BillingPostalCode, BillingCountry: 'United States', NumberOfEmployees, LastModifiedDate: stamp(i * 3 + 2),
}));

const contactSeeds = [
  ['Maya', 'Chen', 'VP of Operations', 'maya.chen@northstar.example', '250 Market Street, Suite 900'],
  ['se', 'Patel', 'Procurement Lead', 'se.patel@cedarpeak.example', '1200 Harbor Avenue'],
  ['Jordan', 'Rivera', 'Finance Director', 'jordan.rivera@meridianfield.example', '400 Congress Avenue'],
  ['Avery', 'Brooks', 'Regional Buyer', 'avery.brooks@blueorchard.example', '233 South Wacker Drive'],
  ['Sam', 'Okafor', 'Clinical Programs Manager', 'sam.okafor@atlasbio.example', '88 Seaport Boulevard'],
  ['Riley', 'Morgan', 'Partner', 'riley.morgan@summitledger.example', '11 Times Square'],
  ['Taylor', 'Kim', 'Project Manager', 'taylor.kim@harborlight.example', 'Not provided'],
  ['Nora', 'Singh', 'Engineering Lead', 'nora.singh@pioneercloud.example', '1 Hacker Way'],
  ['Eli', 'Thompson', 'Executive Director', 'eli.thompson@westbridge.example', '1700 Lincoln Street'],
  ['Quinn', 'James', 'Store Development', 'quinn.james@juniperhome.example', '85 Peachtree Street'],
  ['Lee', 'Garcia', 'IT Administrator', 'lee.garcia@vertexmotion.example', 'we'],
  ['Morgan', 'Price', 'Facilities Director', 'morgan.price@clearwater.example', '601 East Kennedy Boulevard'],
];
const contactRows = contactSeeds.map(([FirstName, LastName, Title, Email, MailingStreet], i) => {
  const account = accountRows[i];
  return { Id: `003000000000${String(i + 1).padStart(3, '0')}AAA`, FirstName, LastName, Title, Email, Phone: `+1 415 555 ${String(1100 + i)}`, MailingStreet, MailingCity: account.BillingCity, MailingPostalCode: account.BillingPostalCode, AccountId: account.Id, Account: { Name: account.Name }, LastModifiedDate: stamp(i * 4 + 3) };
});

const leadSeeds = [
  ['Aria', 'Lopez', 'Marble Bay Design', 'Operations Manager', 'aria.lopez@marblebay.example', '77 Fremont Street', 'San Francisco', '94105', 'Open - Not Contacted'],
  ['Noah', 'Williams', 'Cobalt Fleet Group', 'Fleet Manager', 'noah.williams@cobaltfleet.example', 'se', 'Seattle', '98104', 'Working - Contacted'],
  ['Mila', 'Brown', 'Oakline Medical', 'Practice Administrator', 'mila.brown@oakline.example', '500 Boylston Street', 'Boston', '02116', 'Qualified'],
  ['Ethan', 'Davis', 'Silver Pine Foods', 'Owner', 'ethan.davis@silverpine.example', 'N/A', 'Portland', '97201', 'Open - Not Contacted'],
  ['Isla', 'Wilson', 'Anchor Point Schools', 'Technology Director', 'isla.wilson@anchorpoint.example', '880 Grant Street', 'Denver', '80203', 'Working - Contacted'],
  ['Liam', 'Chen', 'Redwood Analytics', 'Data Governance Lead', 'liam.chen@redwood.example', '2 Palo Alto Square', 'Palo Alto', '94306', 'Qualified'],
  ['Zoe', 'Miller', 'Beacon Civic Labs', 'Program Lead', 'zoe.miller@beaconcivic.example', 'Not provided', 'Tampa', '33602', 'Open - Not Contacted'],
  ['Owen', 'Taylor', 'Copperline Energy', 'Procurement Manager', 'owen.taylor@copperline.example', '100 Congress Avenue', 'Austin', '78701', 'Working - Contacted'],
];
const leadRows = leadSeeds.map(([FirstName, LastName, Company, Title, Email, Street, City, PostalCode, Status], i) => ({
  Id: `00Q000000000${String(i + 1).padStart(3, '0')}AAA`, FirstName, LastName, Company, Title, Email, Phone: `+1 415 555 ${String(2200 + i)}`, Street, City, PostalCode, Country: 'United States', Status, LastModifiedDate: stamp(i * 5 + 4),
}));

export function createDemoData() { return { Account: structuredClone(accountRows), Contact: structuredClone(contactRows), Lead: structuredClone(leadRows) }; }
export function getDemoDescription(name) { return demoDescriptions[name] ? structuredClone(demoDescriptions[name]) : null; }
export function getDemoObjects() { return structuredClone(demoObjectCatalog); }
export function getDemoApps() { return structuredClone(demoApps); }

const at = (record, path) => path.split('.').reduce((value, key) => value?.[key], record);
function matches(record, filter) {
  if (!filter?.field || !filter.operator) return true;
  const actual = at(record, filter.field);
  if (filter.operator === 'isNull') return actual == null || actual === '';
  const expected = String(filter.value ?? '');
  if (filter.operator === 'contains') return String(actual ?? '').toLowerCase().includes(expected.toLowerCase());
  if (filter.operator === 'startsWith') return String(actual ?? '').toLowerCase().startsWith(expected.toLowerCase());
  if (filter.operator === 'eq') return String(actual ?? '').toLowerCase() === expected.toLowerCase();
  if (['gt', 'gte', 'lt', 'lte'].includes(filter.operator)) {
    const left = ['number', 'boolean'].includes(typeof actual) ? Number(actual) : Date.parse(actual);
    const right = typeof actual === 'number' ? Number(expected) : Date.parse(expected);
    if (!Number.isFinite(left) || !Number.isFinite(right)) return false;
    return filter.operator === 'gt' ? left > right : filter.operator === 'gte' ? left >= right : filter.operator === 'lt' ? left < right : left <= right;
  }
  return true;
}
function project(record, paths) {
  const output = { Id: record.Id, LastModifiedDate: record.LastModifiedDate };
  for (const path of paths) {
    const [parent, child] = path.split('.');
    const value = at(record, path) ?? null;
    if (child) { output[parent] ??= {}; output[parent][child] = value; }
    else output[path] = value;
  }
  return output;
}

export function queryDemoRecords({ data, objectName, fields, filter, offset = 0, pageSize = 100 }) {
  const rows = data?.[objectName];
  if (!Array.isArray(rows)) throw new Error('This object is not available in the synthetic demo.');
  const filtered = rows.filter((record) => matches(record, filter));
  const records = filtered.slice(offset, offset + pageSize).map((record) => project(record, fields));
  const next = offset + records.length;
  return { totalSize: filtered.length, records, done: next >= filtered.length, nextCursor: next < filtered.length ? `demo:${objectName}:${next}` : null };
}

export function applyDemoUpdates({ data, objectName, updates }) {
  const rows = data?.[objectName];
  if (!Array.isArray(rows)) throw new Error('This object is not available in the synthetic demo.');
  return updates.map((update) => {
    const record = rows.find((row) => row.Id === update.id);
    if (!record) return { id: update.id, status: 'error', message: 'Record was not found in the demo dataset.' };
    if (record.LastModifiedDate !== update.expectedLastModifiedDate) return { id: update.id, status: 'conflict', message: 'This record changed after it was loaded. Refresh it before applying your edit.' };
    Object.assign(record, update.fields);
    record.LastModifiedDate = new Date().toISOString();
    return { id: update.id, status: 'success', record: structuredClone(record) };
  });
}
