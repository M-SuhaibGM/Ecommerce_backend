import { prisma } from "../models/db";

const demoCategories = [
  {
    id: "10000000-0000-4000-8000-000000000001",
    name: "Lighting",
    slug: "lighting",
    description: "Soft, considered lighting for everyday spaces.",
  },
  {
    id: "10000000-0000-4000-8000-000000000002",
    name: "Objects",
    slug: "objects",
    description: "Small objects made to be lived with.",
  },
  {
    id: "10000000-0000-4000-8000-000000000003",
    name: "Textiles",
    slug: "textiles",
    description: "Comforting textures for slower moments.",
  },
  {
    id: "10000000-0000-4000-8000-000000000004",
    name: "Tabletop",
    slug: "tabletop",
    description: "Pieces for everyday meals and shared tables.",
  },
  {
    id: "10000000-0000-4000-8000-000000000005",
    name: "Furniture",
    slug: "furniture",
    description: "Timeless forms for gathering and unwinding.",
  },
];

const demoProducts = [
  {
    id: "00000000-0000-4000-8000-000000000001",
    name: "Arc table lamp",
    slug: "arc-table-lamp",
    categorySlug: "lighting",
    description:
      "A quiet statement in brushed brass and warm, diffused light. Designed to make the softer hours feel a little more special.",
    price: 148,
    sku: "FOR-LGT-001",
    stock: 12,
    images: [
      "https://images.unsplash.com/photo-1507473885765-e6ed057f782c?auto=format&fit=crop&w=1200&q=85",
    ],
  },
  {
    id: "00000000-0000-4000-8000-000000000002",
    name: "Still life vase",
    slug: "still-life-vase",
    categorySlug: "objects",
    description:
      "Hand-finished stoneware with a tactile, gently irregular glaze. Just as lovely holding a single stem as it is on its own.",
    price: 64,
    sku: "FOR-OBJ-002",
    stock: 18,
    images: [
      "https://images.unsplash.com/photo-1578500494198-246f612d3b3d?auto=format&fit=crop&w=1200&q=85",
    ],
  },
  {
    id: "00000000-0000-4000-8000-000000000003",
    name: "Sunday throw",
    slug: "sunday-throw",
    categorySlug: "textiles",
    description:
      "A soft, breathable throw woven from recycled cotton. The one you reach for on slow mornings and cool evenings.",
    price: 96,
    sku: "FOR-TEX-003",
    stock: 9,
    images: [
      "https://images.unsplash.com/photo-1600369671236-e74521d4b6ad?auto=format&fit=crop&w=1200&q=85",
    ],
  },
  {
    id: "00000000-0000-4000-8000-000000000004",
    name: "Everyday cup set",
    slug: "everyday-cup-set",
    categorySlug: "tabletop",
    description:
      "Two stackable cups in a satin, food-safe glaze. Made for the first coffee, the last tea, and everything between.",
    price: 42,
    sku: "FOR-TAB-004",
    stock: 24,
    images: [
      "https://images.unsplash.com/photo-1511920170033-f8396924c348?auto=format&fit=crop&w=1200&q=85",
    ],
  },
  {
    id: "00000000-0000-4000-8000-000000000005",
    name: "Form lounge chair",
    slug: "form-lounge-chair",
    categorySlug: "furniture",
    description:
      "An easy silhouette in solid ash and natural linen. A considered place to settle in, read on, and stay awhile.",
    price: 520,
    sku: "FOR-FUR-005",
    stock: 4,
    images: [
      "https://images.unsplash.com/photo-1598300056393-4aac492f4344?auto=format&fit=crop&w=1200&q=85",
    ],
  },
  {
    id: "00000000-0000-4000-8000-000000000006",
    name: "Pebble catchall",
    slug: "pebble-catchall",
    categorySlug: "objects",
    description:
      "A small sculptural tray for the things you carry every day. Cast in a softly textured mineral composite.",
    price: 38,
    sku: "FOR-OBJ-006",
    stock: 16,
    images: [
      "https://images.unsplash.com/photo-1490312278390-ab64016e0aa9?auto=format&fit=crop&w=1200&q=85",
    ],
  },
  {
    id: "00000000-0000-4000-8000-000000000007",
    name: "Gather serving bowl",
    slug: "gather-serving-bowl",
    categorySlug: "tabletop",
    description:
      "A generous, low-profile bowl finished by hand. A centerpiece for shared meals and the everyday table.",
    price: 82,
    sku: "FOR-TAB-007",
    stock: 7,
    images: [
      "https://images.unsplash.com/photo-1578749556568-bc2c40e68b61?auto=format&fit=crop&w=1200&q=85",
    ],
  },
  {
    id: "00000000-0000-4000-8000-000000000008",
    name: "Low tide side table",
    slug: "low-tide-side-table",
    categorySlug: "furniture",
    description:
      "Solid oak, softened edges, and a finish that lets the grain do the talking. A little surface for everyday rituals.",
    price: 285,
    sku: "FOR-FUR-008",
    stock: 5,
    images: [
      "https://images.unsplash.com/photo-1499933374294-4584851497cc?auto=format&fit=crop&w=1200&q=85",
    ],
  },
];

const demoCustomers = [
  { email: "avery.morgan@example.test", name: "Avery Morgan" },
  { email: "julian.lee@example.test", name: "Julian Lee" },
  { email: "casey.rivera@example.test", name: "Casey Rivera" },
];

const demoOrders = [
  {
    id: "30000000-0000-4000-8000-000000000001",
    customerEmail: "avery.morgan@example.test",
    status: "DELIVERED",
    createdAt: new Date("2026-05-14T10:30:00.000Z"),
    items: [
      { productSlug: "arc-table-lamp", quantity: 1 },
      { productSlug: "everyday-cup-set", quantity: 2 },
    ],
  },
  {
    id: "30000000-0000-4000-8000-000000000002",
    customerEmail: "julian.lee@example.test",
    status: "SHIPPED",
    createdAt: new Date("2026-10-22T14:15:00.000Z"),
    items: [{ productSlug: "form-lounge-chair", quantity: 1 }],
  },
  {
    id: "30000000-0000-4000-8000-000000000003",
    customerEmail: "casey.rivera@example.test",
    status: "PENDING",
    createdAt: new Date("2026-11-29T09:00:00.000Z"),
    items: [
      { productSlug: "still-life-vase", quantity: 2 },
      { productSlug: "everyday-cup-set", quantity: 1 },
    ],
  },
  {
    id: "30000000-0000-4000-8000-000000000004",
    customerEmail: "avery.morgan@example.test",
    status: "CANCELLED",
    createdAt: new Date("2026-08-03T16:45:00.000Z"),
    items: [
      { productSlug: "gather-serving-bowl", quantity: 1 },
      { productSlug: "pebble-catchall", quantity: 1 },
    ],
  },
] as const;

async function assertProductIdsAreAvailable() {
  const existingProducts = await prisma.product.findMany({
    where: {
      OR: [
        { id: { in: demoProducts.map((product) => product.id) } },
        { slug: { in: demoProducts.map((product) => product.slug) } },
        { sku: { in: demoProducts.map((product) => product.sku) } },
      ],
    },
    select: { id: true, name: true, slug: true, sku: true },
  });

  const byId = new Map(existingProducts.map((product) => [product.id, product]));
  const bySlug = new Map(
    existingProducts.map((product) => [product.slug, product]),
  );
  const bySku = new Map(existingProducts.map((product) => [product.sku, product]));

  for (const product of demoProducts) {
    const sameId = byId.get(product.id);
    const sameSlug = bySlug.get(product.slug);
    const sameSku = bySku.get(product.sku);
    const conflict =
      (sameId && sameId.slug !== product.slug) ||
      (sameSlug && sameSlug.id !== product.id) ||
      (sameSku && sameSku.id !== product.id);

    if (conflict) {
      throw new Error(
        `Cannot seed ${product.slug}: its ID, slug, or SKU is already used by another product.`,
      );
    }
  }
}

async function main() {
  await assertProductIdsAreAvailable();

  const adminEmail = process.env.ADMIN_EMAIL?.trim().toLowerCase();
  if (!adminEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(adminEmail)) {
    throw new Error("Set ADMIN_EMAIL to a valid email address.");
  }
  const admin = await prisma.user.upsert({
    where: { email: adminEmail },
    create: {
      email: adminEmail,
      name: process.env.ADMIN_NAME?.trim() || "Store Admin",
      role: "ADMIN",
    },
    update: { role: "ADMIN" },
  });

  const categoryIds = new Map<string, string>();
  for (const category of demoCategories) {
    const saved = await prisma.category.upsert({
      where: { slug: category.slug },
      create: category,
      update: { name: category.name, description: category.description },
    });
    categoryIds.set(category.slug, saved.id);
  }

  const productIds = new Map<string, string>();
  for (const product of demoProducts) {
    const categoryId = categoryIds.get(product.categorySlug);
    if (!categoryId) {
      throw new Error(`Missing demo category: ${product.categorySlug}`);
    }

    const data = {
      categoryId,
      name: product.name,
      slug: product.slug,
      description: product.description,
      price: product.price,
      sku: product.sku,
      stock: product.stock,
      images: product.images,
      isActive: true,
    };
    const saved = await prisma.product.upsert({
      where: { id: product.id },
      create: { id: product.id, ...data },
      update: data,
    });
    productIds.set(product.slug, saved.id);
  }

  const customerIds = new Map<string, string>();
  for (const customer of demoCustomers) {
    const saved = await prisma.user.upsert({
      where: { email: customer.email },
      create: { ...customer, role: "CUSTOMER" },
      update: { name: customer.name },
    });
    customerIds.set(customer.email, saved.id);
  }

  for (const order of demoOrders) {
    const userId = customerIds.get(order.customerEmail);
    if (!userId) {
      throw new Error(`Missing demo customer: ${order.customerEmail}`);
    }

    const items = order.items.map(({ productSlug, quantity }) => {
      const product = demoProducts.find((entry) => entry.slug === productSlug);
      const productId = productIds.get(productSlug);
      if (!product || !productId) {
        throw new Error(`Missing demo product: ${productSlug}`);
      }

      return {
        productId,
        productName: product.name,
        unitPrice: product.price,
        quantity,
      };
    });
    const subtotal = items.reduce(
      (total, item) => total + item.unitPrice * item.quantity,
      0,
    );
    const shippingFee = subtotal >= 150 ? 0 : 8;
    const address = {
      shippingName: demoCustomers.find(
        (customer) => customer.email === order.customerEmail,
      )?.name ?? order.customerEmail,
      shippingPhone: "503-555-0101",
      shippingLine1: "123 Example Street",
      shippingLine2: null,
      shippingCity: "Portland",
      shippingState: "OR",
      shippingPostalCode: "97201",
      shippingCountry: "US",
    };
    const data = {
      userId,
      status: order.status,
      subtotal,
      shippingFee,
      total: subtotal + shippingFee,
      ...address,
      createdAt: order.createdAt,
    };

    await prisma.order.upsert({
      where: { id: order.id },
      create: { id: order.id, ...data, items: { create: items } },
      update: {
        ...data,
        items: { deleteMany: {}, create: items },
      },
    });
  }

  console.info(
    `Demo data ready: admin ${admin.email}, ${demoCategories.length} categories, ${demoProducts.length} products, ${demoCustomers.length} customers, ${demoOrders.length} orders.`,
  );
}

main()
  .catch((error: unknown) => {
    console.error("Demo data seed failed:", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
