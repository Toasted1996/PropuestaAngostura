//Definimos el la base de datos a usar
const sqlite3 = require('sqlite3').verbose();
const path = require('path');

//Crear/conectar a la base de datos
const database = new sqlite3.Database(path.join(__dirname, 'AngosturaDB.sqlite'), (err)=>{
    if(err) {
        console.error('Error al conectar a la base de datos:', err.message);
    } else {
        console.log('Conexion exitosa a la base de datos');
    }
});


//Crea la tabla de visitantes si no existe
database.serialize(()=>{
    database.run(
    `CREATE TABLE IF NOT EXISTS visitantes (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    rut TEXT UNIQUE NOT NULL,
    nombre TEXT NOT NULL,
    email TEXT NOT NULL,
    telefono TEXT,
    pais TEXT NOT NULL,
    ciudad TEXT NOT NULL,
    fecha_visita_deseada DATE NOT NULL,
    fecha_registro DATETIME DEFAULT CURRENT_TIMESTAMP,
    estado TEXT DEFAULT 'Pendiente',
    fecha_checkin DATETIME
    )`, (err)=>{
        if(err){
            console.error('Error al crear la tabla de visitantes:', err.message);
        } else{
            console.log('Tabla de visitantes creada o ya existe.');
        }
    });
});

module.exports = database;