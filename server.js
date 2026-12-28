require("dotenv").config();

const express = require("express");
const session = require("express-session");
const mysql = require("mysql2/promise");
const multer = require("multer");
const path = require("path");
const fs = require("fs");

const app = express();
app.set("trust proxy",1);
const PORT = Number(process.env.PORT || 3000);

const pool = mysql.createPool({
  host: process.env.DB_HOST || "localhost",
  port: Number(process.env.DB_PORT || 3306),
  user: process.env.DB_USER || "root",
  password: process.env.DB_PASSWORD || "",
  database: process.env.DB_NAME || "sophie_boutique",
  waitForConnections: true,
  connectionLimit: 10,
  queueLimit: 0
});

app.use(express.json({ limit: "2mb" }));
app.use(express.urlencoded({ extended: true }));
app.use(session({
  name: "sophie.sid",
  secret: process.env.SESSION_SECRET || "CAMBIA-ESTA-CLAVE-ANTES-DE-PUBLICAR",
  resave: false,
  saveUninitialized: false,
  proxy:true,
  cookie: {
    httpOnly: true,
    sameSite: "lax",
    secure: "auto",
    maxAge: 1000 * 60 * 60 * 8
  }
}));

app.use("/uploads", express.static(path.join(__dirname, "uploads")));
app.use(express.static(path.join(__dirname, "public")));

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, path.join(__dirname, "uploads")),
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    cb(null, `producto-${Date.now()}-${Math.round(Math.random() * 1e9)}${ext}`);
  }
});
const upload = multer({
  storage,
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.mimetype)) {
      return cb(new Error("Solo se permiten imágenes JPG, PNG o WEBP."));
    }
    cb(null, true);
  }
});

function requireAdmin(req, res, next) {
  if (req.session && req.session.isAdmin) return next();
  return res.status(401).json({ error: "Debes iniciar sesión como administradora." });
}

function isActive(value) {
  if (value === null || value === undefined) return true;
  const normalized = String(value).trim().toLowerCase();
  return !["0", "false", "inactivo", "no", "off"].includes(normalized);
}

function cleanProduct(row) {
  return {
    id_producto: row.id_producto,
    id_categoria: row.id_categoria,
    Codigo: row.Codigo || "",
    nombre: row.nombre || "",
    descripcion: row.descripcion || "",
    precio: Number(row.precio || 0),
    precio_oferta: row.precio_oferta === null ? null : Number(row.precio_oferta),
    Imagen: row.Imagen || "",
    estado: row.estado,
    fecha_registro: row.fecha_registro
  };
}

app.get("/api/estado", async (_req, res) => {
  try {
    await pool.query("SELECT 1");
    res.json({ ok: true, mensaje: "Conexión con MySQL correcta." });
  } catch (error) {
    res.status(500).json({ ok: false, error: "No se pudo conectar con MySQL." });
  }
});

app.get("/api/categorias", async (_req, res) => {
  try {
    const [rows] = await pool.query(
      "SELECT ID, nombre, Activo FROM categorias ORDER BY nombre ASC, ID ASC"
    );
    const seen = new Set();
    const unicas = rows.filter((row) => {
      if (!isActive(row.Activo)) return false;
      const key = String(row.nombre || "").trim().toLowerCase();
      if (!key || seen.has(key)) return false;
      seen.add(key);
      return true;
    });
    res.json(
      unicas.map((row) => ({
        ID: row.ID,
        nombre: row.nombre,
        Activo: row.Activo,
      }))
    );
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: "No se pudieron cargar las categorías." });
  }
});


app.get("/api/productos", async (req, res) => {
  try {
    const { categoria, buscar } = req.query;
    let sql = `
      SELECT p.id_producto, p.id_categoria, p.Codigo, p.nombre, p.descripcion,
             p.precio, p.precio_oferta, p.Imagen, p.estado, p.fecha_registro
      FROM productos p
      LEFT JOIN categorias c ON c.ID = p.id_categoria
      WHERE 1 = 1
    `;
    const params = [];
    if (categoria) {
      sql += " AND p.id_categoria = ?";
      params.push(categoria);
    }
    if (buscar) {
      sql += " AND (p.nombre LIKE ? OR p.Codigo LIKE ? OR p.descripcion LIKE ?)";
      const term = `%${buscar}%`;
      params.push(term, term, term);
    }
    sql += " ORDER BY p.fecha_registro DESC, p.id_producto DESC";
    const [rows] = await pool.query(sql, params);
    res.json(rows.filter(row => isActive(row.estado)).map(cleanProduct));
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: "No se pudieron cargar los productos. Revisa los nombres de las columnas." });
  }
});

app.get("/api/configuracion-publica", (_req, res) => {
  res.json({ whatsapp: process.env.WHATSAPP_NUMBER || "" });
});

app.post("/api/admin/login", (req, res) => {
  const { usuario, clave } = req.body || {};
  const validUser = process.env.ADMIN_USER || "admin";
  const validPassword = process.env.ADMIN_PASSWORD || "";
  if (!validPassword) {
    return res.status(500).json({ error: "Configura ADMIN_PASSWORD en el archivo .env." });
  }
  if (usuario === validUser && clave === validPassword) {
    req.session.isAdmin = true;
    return res.json({ ok: true });
  }
  return res.status(401).json({ error: "Usuario o contraseña incorrectos." });
});

app.post("/api/admin/logout", requireAdmin, (req, res) => {
  req.session.destroy(() => res.json({ ok: true }));
});

app.get("/api/admin/yo", requireAdmin, (_req, res) => res.json({ autenticada: true }));

app.post("/api/admin/productos", requireAdmin, upload.single("imagen"), async (req, res) => {
  try {
    const { id_categoria, Codigo, nombre, descripcion, precio, precio_oferta, estado } = req.body;
    if (!id_categoria || !nombre || precio === undefined || precio === "") {
      return res.status(400).json({ error: "Categoría, nombre y precio son obligatorios." });
    }
    const imagen = req.file ? `/uploads/${req.file.filename}` : (req.body.Imagen || "");
    const [result] = await pool.query(
      `INSERT INTO productos
       (id_categoria, Codigo, nombre, descripcion, precio, precio_oferta, Imagen, estado, fecha_registro)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, NOW())`,
      [
        Number(id_categoria), Codigo || null, nombre.trim(), descripcion || "",
        Number(precio), precio_oferta === "" || precio_oferta === undefined ? null : Number(precio_oferta),
        imagen, estado === undefined ? 1 : estado
      ]
    );
    res.status(201).json({ ok: true, id_producto: result.insertId });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: "No se pudo guardar. Comprueba la estructura de la tabla productos." });
  }
});

app.put("/api/admin/productos/:id", requireAdmin, upload.single("imagen"), async (req, res) => {
  try {
    const id = Number(req.params.id);
    const { id_categoria, Codigo, nombre, descripcion, precio, precio_oferta, estado } = req.body;
    if (!id_categoria || !nombre || precio === undefined || precio === "") {
      return res.status(400).json({ error: "Categoría, nombre y precio son obligatorios." });
    }
    let imagen = req.body.Imagen || "";
    if (req.file) imagen = `/uploads/${req.file.filename}`;
    await pool.query(
      `UPDATE productos
       SET id_categoria=?, Codigo=?, nombre=?, descripcion=?, precio=?, precio_oferta=?, Imagen=?, estado=?
       WHERE id_producto=?`,
      [
        Number(id_categoria), Codigo || null, nombre.trim(), descripcion || "",
        Number(precio), precio_oferta === "" || precio_oferta === undefined ? null : Number(precio_oferta),
        imagen, estado === undefined ? '1' : estado, id
      ]
    );
    res.json({ ok: true });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: "No se pudo actualizar el producto." });
  }
});

app.delete("/api/admin/productos/:id", requireAdmin, async (req, res) => {
  try {
    // Baja lógica: conserva el registro en MySQL.
    await pool.query("DELETE FROM  productos WHERE id_producto = ?", [Number(req.params.id)]);
    res.json({ ok: true });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: "No se pudo desactivar el producto." });
  }
});

app.use((err, _req, res, _next) => {
  console.error(err);
  res.status(400).json({ error: err.message || "Ocurrió un error." });
});

async function start() {
  try {
    await pool.query("SELECT 1");
    console.log("Conectado a MySQL:", process.env.DB_NAME || "sophie_boutique");
    app.listen(PORT, "0.0.0.0", () => {
      console.log(`SOPHIE BOUTIQUE disponible en http://localhost:${PORT}`);
    });
  } catch (error) {
    console.error("No se pudo conectar con MySQL. Revisa tu archivo .env.", error.message);
    process.exit(1);
  }
}
start();
