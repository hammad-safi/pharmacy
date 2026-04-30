// ============================================
// DEVELOPMENT DEMO DATA (Development mode only)
// ============================================
// Demo products for testing - only loaded in development mode
import { DEFAULT_IMAGE } from './utils.js';

const DEMO_DATE = '2024-01-15T00:00:00.000Z';

const demoProducts = [
  {
    name: 'Demo Product 1',
    category: 'Test',
    barcode: 'DEMO001',
    price: 100,
    costPrice: 60,
    unit: 'pcs',
    image: DEFAULT_IMAGE,
    description: 'First demo product for testing',
    createdAt: DEMO_DATE,
  },
  {
    name: 'Demo Product 2',
    category: 'Test',
    barcode: 'DEMO002',
    price: 200,
    costPrice: 120,
    unit: 'pcs',
    image: DEFAULT_IMAGE,
    description: 'Second demo product for testing',
    createdAt: DEMO_DATE,
  },
  {
    name: 'Demo Product 3',
    category: 'Test',
    barcode: 'DEMO003',
    price: 150,
    costPrice: 90,
    unit: 'box',
    image: DEFAULT_IMAGE,
    description: 'Third demo product for testing',
    createdAt: DEMO_DATE,
  },
];

const demoSuppliers = [
  {
    name: 'Demo Supplier 1',
    phone: '+1234567890',
    email: 'supplier1@demo.com',
    address: '123 Test Street',
    createdAt: DEMO_DATE,
  },
  {
    name: 'Demo Supplier 2',
    phone: '+0987654321',
    email: 'supplier2@demo.com',
    address: '456 Demo Avenue',
    createdAt: DEMO_DATE,
  },
];

const demoCustomers = [
  {
    name: 'Demo Customer 1',
    phone: '0300-1111111',
    email: 'customer1@demo.com',
    address: '789 Customer Lane',
    createdAt: DEMO_DATE,
  },
];

const demoStudents = [
  {
    name: 'Demo Student 1',
    fatherName: 'Father Name',
    rollNumber: 'STU-DEMO-001',
    phone: '0312-2222222',
    fatherPhone: '0300-3333333',
    class: 'Class 5',
    address: 'Demo Address',
    createdAt: DEMO_DATE,
  },
];

const demoExpenses = [
  {
    title: 'Demo Expense',
    amount: 5000,
    category: 'Testing',
    date: DEMO_DATE,
    note: 'This is demo data',
  },
];

const demoSettings = [
  { key: 'shopName', value: 'Demo Shop' },
  { key: 'currency', value: 'Rs' },
];
// ============================================
// CATEGORY COLORS - Business-specific
// ============================================
export const categoryColors = {
  general: {
    Biscuits: '#2563eb',
    Chocolates: '#f97316',
    Beverages: '#14b8a6',
    Snacks: '#e11d48',
    Dairy: '#8b5cf6',
  },
  jaggery: {
    'Jaggery Blocks': '#92400e',
    'Jaggery Powder': '#f59e0b',
    Molasses: '#78350f',
    'Jaggery Cubes': '#d97706',
    'Palm Jaggery': '#b45309',
    'Jaggery Snacks': '#fcd34d',
    'Date Jaggery': '#78350f',
    'Molasses Powder': '#92400e',
    Syrups: '#d97706',
    'Sugarcane Jaggery': '#f59e0b',
  },
  cosmetics: {
    Skincare: '#ec4899',
    Makeup: '#8b5cf6',
    Fragrances: '#f472b6',
    'Hair Care': '#a855f7',
    'Body Care': '#d946ef',
    'Nail Care': '#f0abfc',
  },
};

// ============================================
// SEED DATABASE FUNCTION
// ============================================
export async function seedDatabase(targetDB, businessType = 'general') {
  // Only seed demo data in development mode
  if (import.meta.env.DEV !== true) {
    console.log('Production mode: Skipping demo data. Database stays empty.');
    return;
  }

  // Check if already seeded
  const productCount = await targetDB.products.count();
  if (productCount > 0) {
    console.log('Demo data already loaded.');
    return;
  }

  try {
    console.log('Development mode: Loading demo data for testing...');

    // Note: Categories are automatically initialized by database V3 upgrade hook
    // Do not add them here to avoid duplicates

    // Add demo products
    await targetDB.products.bulkAdd(demoProducts);
    const allProducts = await targetDB.products.toArray();
    const productIds = allProducts.map((p) => p.id);

    // Add inventory for products
    const inventoryItems = productIds.map((productId) => ({
      productId,
      quantity: 50,
      lowStockThreshold: 10,
      lastUpdated: DEMO_DATE,
    }));
    await targetDB.inventory.bulkPut(inventoryItems);

    // Add suppliers
    await targetDB.suppliers.bulkAdd(demoSuppliers);

    // Add expenses
    await targetDB.expenses.bulkAdd(demoExpenses);

    // Add settings
    await targetDB.settings.bulkPut(demoSettings);

    // Add customers/students based on business type
    if (businessType === 'general') {
      await targetDB.students.bulkAdd(demoStudents);
    } else {
      await targetDB.customers.bulkAdd(demoCustomers);
    }

    console.log(`Demo data loaded successfully for development (${businessType} business)`);
  } catch (error) {
    console.error('Failed to seed demo data:', error);
  }
}