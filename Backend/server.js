//Servidor de express 
const express = require('express');
const cors = require('cors');
const database = require('./database.js');
const app = express();
const PORT = 5000;

//Middleware
app.use(cors());
app.use(express.json());

// Ruta de Health Check
app.get('/api/health', (req, res) => {
    res.json({ 
        status: 'OK', 
        message: 'Servidor funcionando correctamente',
        timestamp: new Date().toISOString()
    });
});

//RUTAS
//Ruta registro visitantes
app.post('/api/visitantes', (req, res)=>{
    const {rut, nombre, email, telefono, pais, ciudad, fecha_visita} = req.body;

    //Validacion de datos
    if(!rut || !nombre || !email || !telefono || !pais || !ciudad || !fecha_visita) {
        return res.status(400).json({message: 'Todos los campos son obligatorios'
            
        });
    }
    
    //Validacion de la fecha (YYYY-MM-DD)
    const fechaRegex = /^\d{4}-\d{2}-\d{2}$/;
    if(!fechaRegex.test(fecha_visita)){ 
        return res.status(400).json({message: 'La fecha de visita debe tener formato YYYY-MM-DD'
        });
    }
    // Validacionde fechas pasadas
    const fechaDeseada = new Date (fecha_visita);
    const fechaActual = new Date();
    fechaActual.setHours(0,0,0,0); //Establece la hora a las 00:00:00 para comparar solo las fechas

    if(fechaDeseada < fechaActual){
        return res.status(400).json({message:'La fecha de visita no puede ser anterior a la actual'});
    }
    //Query para guardar los datos de visitantes
    const query = ` INSERT INTO visitantes (rut, nombre, email, telefono, pais, ciudad, fecha_visita) VALUES (?,?,?,?,?,?,?)`;

    database.run(query, [rut, nombre, email, telefono, pais, ciudad, fecha_visita], function(err){
        if(err){
            if(err.message.includes('UNIQUE')) {
                return res.status(400).json({
                    error: 'El RUT ya se encuentra registrado'
                });
            }
            console.error('Error al registar visitante:', err);
            return res.status(500).json({error: 'Error interno del servidor'    
            });
        }
        res.status(201).json({message: 'Visitante registrado exitosamente',
            id: this.lastID,
            rut: rut,
            fecha_visita: fecha_visita
        });
    });
});


// Ruta busqueda de visitantes
app.get('/api/visitantes/:rut', (req, res) => {
    const { rut } = req.params;
    const query = `SELECT * FROM visitantes WHERE rut = ?`;

    // Ejecucion de la consulta
    database.get(query, [rut], (err, row)=> {
        if(err){
            return res.status(500).json({error: 'Error al buscar el visitante', err
            });
        }
        if(!row){
            return res.status(404).json({error: 'Visitante no encontrado'
            });
        }
        res.json(row);
    });
});

//Ruta check-in visitaas
app.patch('/api/visitantes/:rut/checkin', (req, res)=>{
    const { rut } = req.params;
    const query = `UPDATE visitantes SET estado = 'Ingresado', fecha_checkin = CURRENT_TIMESTAMP WHERE rut = ?`;

    database.run(query, [rut], function(err){
        if(err){
            console.log('Error al realizar el check-in: ', err);
            return res.status(500).json({error: 'Error al realizar el check-in'
            });
        }

        if(this.changes === 0) {
            return res.status(404).json({error: 'Visitante no encontrado'
            });
        }
        res.json({message: 'Check-in realizado exitosamente', 
            rut: rut
        });
    });
});

//Ruta obtencion datos de visitantes
app.get('/api/visitantes', (req, res)=>{
    const query = `SELECT * FROM visitantes ORDER BY fecha_registro DESC`;
    database.all(query, [], (err, rows)=>{
        if(err){
            console.error('Error al obtener los visitantes: ', err);
            return res.status(500).json({error: 'Error al obtener los visitantes'
            });
        }
        res.json(rows);
    });
});

//Ruta obtencion de metricas para el dashboard
app.get('/api/metricas', (req, res) =>{
    const metricas = {};

    //Total de visitantes registrados
    database.get(`SELECT COUNT(*) AS total FROM visitantes`, [], (err, row) =>{
        if(err){                
            return res.status(500).json({error: 'Error al obtener las métricas'});
        }
        metricas.totalVisitantes = row.total;

        // Total de visitantes con check-in
        database.get('SELECT COUNT(*) AS total_checkin FROM visitantes WHERE estado = "Ingresado"', [], (err, row) => {
            metricas.totalCheckIn = row.total_checkin;

            //Visitantes por pais
            database.all('SELECT pais, COUNT(*) AS total FROM visitantes GROUP BY pais ORDER BY total DESC',[], (err, rows) => {
                metricas.visitantesPais = rows;

                //Visitantes por ciudad
                database.all('SELECT ciudad, COUNT(*) AS total FROM visitantes GROUP BY ciudad ORDER BY total DESC LIMIT 10', [], (err, rows)=>{
                    metricas.visitantesCiudad = rows;
                
                    //Visitantes por día (Last 30 days)
                    database.all(`SELECT DATE(fecha_registro) AS fecha, COUNT(*) AS total FROM visitantes GROUP BY DATE(fecha_registro) ORDER BY fecha DESC LIMIT 30`, [],
                        (err, rows) =>{
                            metricas.visitantesPorDia = rows;
                            //Proximas visitas
                            database.all(`SELECT fecha_visita, COUNT(*) as total
                                FROM visitantes
                                WHERE DATE(fecha_visita)>= DATE('now')
                                GROUP BY fecha_visita 
                                ORDER BY fecha_visita ASC
                                LIMIT 7`, [], (err, rows)=>{
                                    metricas.proximasVisitas = rows;
                                    
                                    res.json(metricas);
                                });
                        });
                });
            }); 
        });
    });
});

//Ruta exportar visitantes a Excel
app.get('/api/visitantes/export/excel', async(req, res)=>{
    
    //Query para obtener datos de visitantes
    const query = 'SELECT * FROM visitantes ORDER BY fecha_registro DESC';
    database.all(query, [], async(err, rows)=>{
        if(err){
            console.log('Error al obtener los datos: ', err);
            return res.status(500).json({error: 'Error al exportar los datos'});
        }

        //Creacion del libro
        try{
            const workbook = new ExcelJS.Workbook();
            const worksheet = workbook.addWorksheet('Visitantes');

            //Definir las columnas
            worksheet.columns =[
                {header: 'ID', key: 'id', width: 10},
                {header: 'RUT', key: 'rut', width: 15},
                {header: 'Nombre', key: 'nombre', width: 30},
                {header: 'Email', key: 'email', width: 30},
                {header: 'Telefono', key: 'telefono', width: 15},
                {header: 'Pais', key: 'pais', width: 20},
                {header: 'Ciudad', key: 'ciudad', width: 20},
                {header: 'Fecha visita', key: 'fecha_visita', width: 20},
                {header: 'Fecha registro', key: 'fecha_registro', width: 25},
                {header: 'Estado', key: 'estado', width: 15},
                {header: 'Fecha check-in', key: 'fecha_checkin', width: 25},
            ];

            //Estilos de los encabezados
            worksheet.getRow(1).font = {bold: true};
            worksheet.getRow(1).fill ={
                type: 'pattern',
                pattern: 'solid',
                fgColor: {argb: 'FF4472C4'}
            };
            worksheet.getRow(1).font.color = {argb: 'FFFFFFFF'};

            //Insercion de datos
            rows.forEach(row =>{
                worksheet.addRow(row);
            });

            //Configuracion de respuestas
            res.setHeader(
                'Content-Type',
                'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
            );
            res.setHeader(
                'Content-Disposition',
                `attachment; filename=visitantes_${new Date().toISOString().split('T')[0]}.xlsx`
            );
            await workbook.xlsx.write(res);
            res.end();
        }catch (error){
            console.error('Error al generar el archivo Excel: ', error);
            res.status(500).json({error: 'Error al generar el archivo Excel'});
        }
    });
});

//Filtro de visitantes por rango de fechas
app.get('/api/visitantes/filtro/fechas', (req, res)=>{
    const { fecha_inicio, fecha_fin } = req.query;

    if(!fecha_inicio || !fecha_fin){
        return res.status(400).json({error: 'Debe proporcionar fecha inicio y fecha fin'});
    }
    const query =  `SELECT * FROM visitantes
    WHERE DATE(fecha_registro) BETWEEN ? AND ?
    ORDER BY fecha_registro DESC`;

    database.all(query, [fecha_inicio, fecha_fin], (err, rows)=>{
        if(err){
            console.error('Error al filtrar visitantes: ', err);
            return res.status(500).json({error: 'Error al filtrar visitantes'});

        }
        res.json(rows);
    });
});

// Middleware para rutas no encontradas (404)
app.use((req, res) => {
    res.status(404).json({
        error: 'Ruta no encontrada',
        path: req.path
    });
});

// Middleware para errores generales
app.use((err, req, res, next) => {
    console.error('Error no manejado:', err);
    res.status(500).json({
        error: 'Error interno del servidor',
        message: err.message
    });
});

//Iniciar el servidor
app.listen(PORT, () =>{
    console.log(` Servidor iniciado correctamente en http://localhost:${PORT}`);
    console.log(` Dashboard metrics: http://localhost:${PORT}/api/metricas`);
    console.log(` Health check: http://localhost:${PORT}/api/health`);
})
