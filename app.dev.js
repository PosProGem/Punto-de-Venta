// ====================================================================
// 💾 GESTOR DINÁMICO DE DISCO DURO (IndexedDB MULTI-TENANT)
// ====================================================================
// ====================================================================
// 💾 GESTOR DINÁMICO DE DISCO DURO (IndexedDB MULTI-TENANT)
// ====================================================================
window.getNombreDBLocal = function() {
    // 1. Consultamos primero localStorage (100% seguro, sin tocar pb)
    let idNegocio = localStorage.getItem('pos_negocio_id_saas');

    // 2. Si no está en storage, consultamos mediante window.pb
    if (!idNegocio && typeof window !== 'undefined' && window.pb && window.pb.authStore && window.pb.authStore.isValid && window.pb.authStore.model) {
        idNegocio = window.pb.authStore.model.negocio_id;
    }

    // 🛑 Si NO hay negocio vinculado, devolvemos null (no inventar "POS_Database")
    return idNegocio ? `POS_Database_${idNegocio}` : null;
};

window.conectarDBLocal = function() {
    let nombreDB = window.getNombreDBLocal();
    
    // 🛑 CANDADO: Si no hay negocio vinculado, no crear ni abrir base de datos
    if (!nombreDB) {
        console.warn("🛑 Base de datos local en pausa: Terminal no vinculada a ningún negocio.");
        window.dbLocal = null;
        return;
    }

    if (typeof Dexie !== 'undefined') {
        window.dbLocal = new Dexie(nombreDB);
        window.dbLocal.version(2).stores({
            cortes: 'id, fecha, cajero, sucursal',
            ventas: 'id, fecha, cajero, sucursal',
            turnos: 'id_sesion, fecha_cierre, cajero, sucursal',
            kardex: 'id, fecha, codigo, tipo, sucursal',
            productos: 'id, codigo, nombre, departamento'
        });
        console.log("💾 Base de datos local conectada a:", nombreDB);
    }
};

// 🛑 Conectar disco local al arrancar ÚNICAMENTE si la terminal está vinculada
if (localStorage.getItem('pos_negocio_id_saas')) {
    window.conectarDBLocal();
}

// Conectar disco local al arrancar
window.conectarDBLocal();
// ====================================================================
// === 1. CONEXIÓN A POCKETBASE EN LA NUBE ===
// ====================================================================
const urlPod = localStorage.getItem('pos_pod_url') || 'https://onyx-badger.pikapod.net';
const pb = new PocketBase(urlPod);
window.pb = pb;
pb.autoCancellation(false);
window.pb = pb; // 👈 Agrega esta línea justo debajo

// ====================================================================
// 🛡️ SELLO GLOBAL MULTI-EMPRESA (INTERCEPTOR BLINDADO V4)
// ====================================================================
if (typeof pb !== 'undefined') {
    pb.beforeSend = function (url, options) {
        
        // 🛑 REGLA DE ORO: Jamás tocar las peticiones de Login o creación de usuarios de PocketBase
        if (url.includes('/auth-with-password') || url.includes('/auth-refresh') || url.includes('/api/collections/users/')) {
            return { url, options }; // Dejar pasar intacto
        }

        let miNegocioId = null;
        if (pb.authStore.isValid && pb.authStore.model && pb.authStore.model.negocio_id) {
            miNegocioId = pb.authStore.model.negocio_id;
            localStorage.setItem('pos_negocio_id_saas', miNegocioId);
        } else {
            miNegocioId = localStorage.getItem('pos_negocio_id_saas');
        }

        if (miNegocioId && (options.method === 'POST' || options.method === 'PATCH')) {
            if (options.body && !(options.body instanceof FormData)) {
                try {
                    let esTexto = typeof options.body === 'string';
                    let payload = esTexto ? JSON.parse(options.body) : options.body;
                    
                    // 1. Inyectamos la firma obligatoria
                    payload.negocio_id = miNegocioId;
                    
                    // 2. Destruimos cualquier ID falso (13 dígitos) para que PocketBase genere el de 15
                    if (payload.id && String(payload.id).length !== 15) {
                        delete payload.id;
                    }
                    
                    // 3. Limpiamos basura de diagnóstico
                    delete payload.test;

                    // Empaquetamos de nuevo en el mismo formato que venía
                    options.body = esTexto ? JSON.stringify(payload) : payload;
                } catch (e) {
                    console.warn("⚠️ Sello Global no pudo procesar este paquete:", e);
                }
            }
        }
        
        return { url, options }; 
    };
}
// ====================================================================
// === 2. ADAPTADOR POCKETBASE (MOTOR BLINDADO ANTI-RESET Y ANTI-CLONES) ===
// ====================================================================
// ====================================================================
// === 2. ADAPTADOR POCKETBASE (MOTOR BLINDADO ANTI-RESET Y ANTI-CLONES) ===
// ====================================================================
// ====================================================================
// === ADAPTADOR FIREBASE -> POCKETBASE (SINTAXIS Y LLAVES VERIFICADAS) ===
// ====================================================================
const db = {
    enablePersistence: () => Promise.resolve(),
    collection: function(colName) {
        return {
            get: async function() {
                try {
                    // Límite de 200 para evitar Error 400 en Pikapod
                    let records = (await pb.collection(colName).getList(1, 300, { sort: '-updated', requestKey: null })).items;
                    let mapa = {}; records.forEach(r => mapa[r.doc_id || r.id] = r);
                    return { forEach: (cb) => Object.values(mapa).forEach(r => cb({ id: r.doc_id || r.id, data: () => r.data || r })) };
                } catch(e) { console.error(e); return { forEach: ()=>{} }; }
            },
            
           onSnapshot: async function(callback) {
                let intentando = false;
                let iniciarRadar = async () => {
                    if(intentando) return;
                    intentando = true;
                    
                    try {
                        let cache = [];
                        // 🛠️ CORRECCIÓN: El nombre real de la tabla de inventario en IndexedDB es "productos"
                        let tablaLocal = colName === "inventario" ? "productos" : colName;

                        // 1. CARGA INMEDIATA DESDE DISCO / MEMORIA (Blindaje 100% Offline)
                        if (colName === "inventario" && typeof inv !== 'undefined' && Object.keys(inv).length > 0) {
                            cache = Object.keys(inv).map(k => ({ doc_id: k, data: inv[k] }));
                        } else if (window.dbLocal && dbLocal[tablaLocal]) {
                            try {
                                let locales = await dbLocal[tablaLocal].toArray();
                                if (locales && locales.length > 0) {
                                    cache = locales.map(r => ({ doc_id: r.doc_id || r.id, data: r.data || r }));
                                }
                            } catch(e) {}
                        }

                        if (cache.length === 0 && navigator.onLine) {
                            try {
                                cache = (await pb.collection(colName).getList(1, 300, { sort: '-updated', requestKey: null })).items;
                            } catch(e) { console.warn(`Fallo inicial al descargar [${colName}]`); }
                        }

                        let emitCambio = (cambiosLista = null) => {
                            callback({
                                docChanges: () => cambiosLista || cache.map(r => ({
                                    type: 'added',
                                    doc: { id: r.doc_id || r.id, data: () => (r.data && typeof r.data === 'object') ? r.data : r }
                                })),
                                forEach: (cb) => cache.forEach(r => {
                                    let key = r.doc_id || r.id;
                                    let dataObj = (r.data && typeof r.data === 'object') ? r.data : r;
                                    cb({ id: key, data: () => dataObj });
                                })
                            });
                        };

                        emitCambio();

                        if (!navigator.onLine) {
                            intentando = false;
                            window.addEventListener('online', () => iniciarRadar(), { once: true });
                            return;
                        }

                        // ⚡ 2. RADAR EN VIVO
                        pb.collection(colName).subscribe('*', function(e) {
                            let key = e.record.doc_id || e.record.id;
                            let dataObj = (e.record.data && typeof e.record.data === 'object') ? e.record.data : e.record;
                            let tipoCambio = e.action === 'delete' ? 'removed' : (e.action === 'create' ? 'added' : 'modified');

                            if (e.action === 'create' || e.action === 'update') {
                                let idx = cache.findIndex(x => (x.doc_id || x.id) === key);
                                if (idx > -1) cache[idx] = e.record; 
                                else cache.push(e.record); 
                                if (colName === "inventario" && window.inv) window.inv[key] = dataObj;
                            } else if (e.action === 'delete') {
                                cache = cache.filter(x => (x.doc_id || x.id) !== key);
                                if (colName === "inventario" && window.inv) delete window.inv[key];
                            }

                            emitCambio([{ type: tipoCambio, doc: { id: key, data: () => dataObj } }]);
                        });

                        console.log(`✅ Radar conectado para [${colName}].`);

                        // 🚀 3. ACTUALIZACIÓN DELTA PROTEGIDA
                        if (colName === "inventario") {
                            // 🛡️ ESCUDO OFFLINE: Si hay ventas en la mochila pendientes de subir, 
                            // prohibimos la descarga Delta para no borrar los descuentos de stock locales.
                            let ventasPendientes = (window.ventas || []).filter(v => v.sync_pendiente).length;
                            if (ventasPendientes > 0) {
                                console.warn(`⏳ Delta pausado: Hay ${ventasPendientes} venta(s) pendientes. Protegiendo stock local...`);
                                return;
                            }

                            pb.collection('inventario').getList(1, 500, { sort: '-updated', requestKey: null })
                            .then(res => {
                                let actualizados = [];
                                res.items.forEach(r => {
                                    let idProd = r.doc_id || r.id;
                                    let dataNueva = (r.data && typeof r.data === 'object') ? r.data : r;
                                    dataNueva.id = idProd;
                                    dataNueva.cod = dataNueva.cod || idProd; // 🛡️ Seguro anti-desaparición

                                    let actual = (typeof inv !== 'undefined' && inv) ? inv[idProd] : null;
                                    
                                    if (!actual) {
                                        if (window.inv) window.inv[idProd] = dataNueva;
                                        actualizados.push(dataNueva);
                                    } else if (actual.pv !== dataNueva.pv || actual.cos !== dataNueva.cos || actual.stock !== dataNueva.stock) {
                                        // Actualiza de forma segura sin romper la estructura en memoria
                                        Object.assign(actual, dataNueva);
                                        actualizados.push(dataNueva);
                                    }
                                });

                                if (actualizados.length > 0) {
                                    console.log(`⚡ Sincronización Delta: ${actualizados.length} producto(s) alineados con la nube.`);
                                    if (window.dbLocal && dbLocal.productos) {
                                        dbLocal.productos.bulkPut(actualizados).catch(()=>{});
                                    }
                                    if (typeof renderI === 'function' && typeof tabActual !== 'undefined' && tabActual === 'i-tab') renderI();
                                }
                            }).catch(()=>{});
                        }

                    } catch (e) { 
                        intentando = false;
                        setTimeout(iniciarRadar, 5000); 
                    }
                };
                iniciarRadar();
            },
            
            orderBy: function(field, direction) {
                return {
                    get: async function() {
                        try {
                            let records = (await pb.collection(colName).getList(1, 300, { sort: '-created', requestKey: null })).items;
                            let mapa = {}; records.forEach(r => mapa[r.doc_id || r.id] = r);
                            let unicos = Object.values(mapa);
                            unicos.sort((a, b) => {
                                let dataA = a.data || a, dataB = b.data || b;
                                let valA = dataA[field], valB = dataB[field];
                                if (valA < valB) return direction === 'desc' ? 1 : -1;
                                if (valA > valB) return direction === 'desc' ? -1 : 1;
                                return 0;
                            });
                            return { forEach: (cb) => unicos.forEach(r => cb({ id: r.doc_id || r.id, data: () => r.data || r })) };
                        } catch(e) { return { forEach: ()=>{} }; }
                    }
                };
            },
            
            doc: function(docId) {
                docId = String(docId).trim();
                return {
                    set: async function(dataObj) {
                        dataObj.updatedAt = Date.now();
                        
                        if (colName === "inventario" && typeof inv !== 'undefined') {
                            inv[docId] = dataObj;
                            try { localStorage.setItem("pos_precision_v6", JSON.stringify(inv)); } catch(e){}
                        }

                        let reintentos = 3;
                        for (let i = 1; i <= reintentos; i++) {
                            try {
                                let llaveUnica = `${colName}_${docId}_${Date.now()}_${Math.random()}`;
                                let record = null;
                                
                                try { 
                                    record = await pb.collection(colName).getFirstListItem(`doc_id="${docId}"`, { requestKey: llaveUnica + "_busca" }); 
                                } catch (e) {
                                    // 🛡️ PARCHE ANTI-DUPLICADOS: Solo ignoramos si el error es 404 (No existe). Si es fallo de red, abortamos para no duplicar.
                                    if (e.status !== 404) throw e; 
                                }

                                let limpio = JSON.parse(JSON.stringify(dataObj));
                                delete limpio.id; delete limpio.collectionId; delete limpio.collectionName; 
                                delete limpio.created; delete limpio.updated;
                                if (limpio.data) delete limpio.data;

                                let payload = { doc_id: docId, data: limpio };

                                if (record) {
                                    await pb.collection(colName).update(record.id, payload, { requestKey: llaveUnica + "_upd" });
                                } else {
                                    await pb.collection(colName).create(payload, { requestKey: llaveUnica + "_cre" });
                                }
                                return true; 

                            } catch (error) {
                                let esSuperpuesta = (error.isAbort || error.status === 0 || error.status >= 500 || JSON.stringify(error.response || {}) === "{}");
                                if (esSuperpuesta && i < reintentos) {
                                    await new Promise(resolve => setTimeout(resolve, 300));
                                    continue; 
                                }
                                let motivo = error.response ? JSON.stringify(error.response.data || error.response) : error.message;
                                console.warn(`📦 Guardado en Mochila Offline [${colName} -> ${docId}]. Motivo: ${motivo || 'Fallo de red'}`);
                                
                                let mochila = JSON.parse(localStorage.getItem("pos_mochila")) || [];
                                mochila = mochila.filter(m => !(m.col === colName && m.id === docId));
                                mochila.push({ col: colName, id: docId, data: dataObj });
                                localStorage.setItem("pos_mochila", JSON.stringify(mochila));
                                return false; 
                            }
                        }
                    },

                    onSnapshot: async function(callback) {
                        let emit = (exists, data) => callback({ exists, data: () => data });
                        let intentandoDoc = false;
                        let iniciarRadarDoc = async () => {
                            if(intentandoDoc) return;
                            intentandoDoc = true;
                            try {
                                let record = await pb.collection(colName).getFirstListItem(`doc_id="${docId}"`);
                                emit(true, record.data || record);
                                pb.collection(colName).subscribe('*', function(e) {
                                    if ((e.record.doc_id || e.record.id) === docId) {
                                        if (e.action === 'delete') emit(false, {});
                                        else emit(true, e.record.data || e.record);
                                    }
                                });
                            } catch (e) { 
                                intentandoDoc = false;
                                if(e.status === 404) { emit(false, {}); } 
                                else { setTimeout(iniciarRadarDoc, 5000); } 
                            }
                        };
                        iniciarRadarDoc();
                    }
               }; // <-- Cierra el return de la función doc
            } // <-- Cierra doc: function(docId)
        }; // <-- Cierra el return de la función collection
    } // <-- Cierra collection: function(colName)
};
// =========================================================================
// 📡 RADAR EN TIEMPO REAL: CLIENTES (CORRECCIÓN JSON DATA)
// =========================================================================
if (typeof pb !== 'undefined') {
    pb.collection('clientes').subscribe('*', function (e) {
        let clave = e.record.doc_id || e.record.id;
        
        if (e.action === 'create' || e.action === 'update') {
            if (typeof clientes !== 'undefined') {
                if (!clientes[clave]) clientes[clave] = {};
                
                // 🚀 CORRECCIÓN: Los datos reales viven dentro de la caja "data"
                let datosNube = e.record.data || e.record;

                clientes[clave].saldo = parseFloat(datosNube.saldo) || 0;
                clientes[clave].historial = datosNube.historial || [];
                clientes[clave].nom = datosNube.nom || clientes[clave].nom;
                clientes[clave].limite = datosNube.limite || clientes[clave].limite;
                
                try { localStorage.setItem("pos_clientes_v1", JSON.stringify(clientes)); } catch(err){}
            }
        } else if (e.action === 'delete') {
            if (typeof clientes !== 'undefined' && clientes[clave]) {
                delete clientes[clave];
                try { localStorage.setItem("pos_clientes_v1", JSON.stringify(clientes)); } catch(err){}
            }
        }

        // Refrescamos la tabla del fondo
        if (typeof renderClientes === 'function') renderClientes(); 
        
        // 🌟 Auto-refresco del modal si es que lo tienes abierto viendo a ese mismo cliente
        let modalHist = document.getElementById('modalHistorialCli');
        if (modalHist && modalHist.style.display === 'block' && window.clienteActivoHistorial === clave) {
            if (typeof window.abrirHistorialCli === 'function') window.abrirHistorialCli(clave);
        }

    }).then(() => {
        console.log("✅ Radar conectado para [clientes]. Escuchando abonos (Filtro JSON)...");
    }).catch(err => {
        console.warn("⚠️ No se pudo conectar el Radar de clientes:", err);
    });
}
// ====================================================================
// 🌐 SINCRONIZADOR EN TIEMPO REAL ULTRA-RÁPIDO (PROCESAMIENTO EN LOTE)
// ====================================================================
let bufferKardex = [];
let temporizadorKardex = null;

if (typeof pb !== 'undefined') {
    pb.collection('kardex').subscribe('*', function (e) {
        if (e.action === 'create' || e.action === 'update') {
            const miNeg = window.obtenerNegocioIdActual();
            if (miNeg && e.record?.negocio_id && String(e.record.negocio_id) !== String(miNeg)) {
                return; // Ignorar eventos de otros negocios
            }

            const normalizado = window.normalizarRegistroKardex(e.record, true);
            if (!normalizado) return;

            bufferKardex.push(normalizado);

            clearTimeout(temporizadorKardex);
            temporizadorKardex = setTimeout(async () => {
                let loteRaw = bufferKardex.splice(0, bufferKardex.length);
                if (loteRaw.length === 0) return;

                // Deduplicar dentro del mismo lote por id canónico
                const mapaLote = new Map();
                loteRaw.forEach(item => mapaLote.set(String(item.id), item));
                const lote = Array.from(mapaLote.values());

                if (window.dbLocal && dbLocal.kardex) {
                    await dbLocal.kardex.bulkPut(lote).catch(() => {});
                }

                if (!Array.isArray(window.historialKardex)) window.historialKardex = [];
                let mapaIndices = new Map(window.historialKardex.map((item, idx) => [String(item.doc_id || item.id), idx]));

                for (let i = 0; i < lote.length; i++) {
                    let mov = lote[i];
                    let clave = String(mov.id);
                    if (mapaIndices.has(clave)) {
                        window.historialKardex[mapaIndices.get(clave)] = mov;
                    } else {
                        window.historialKardex.unshift(mov);
                        // Reconstruir índices tras unshift o simplemente reordenar al final
                        mapaIndices = new Map(window.historialKardex.map((item, idx) => [String(item.doc_id || item.id), idx]));
                    }
                }

                window.historialKardex.sort((a, b) => (b._ts || 0) - (a._ts || 0));
                if (window.historialKardex.length > 1500) {
                    window.historialKardex = window.historialKardex.slice(0, 1500);
                }

                // Invalidar caché indexada para que la pestaña Kardex vea lo nuevo sin mellizos
                kardexIndexado = null;
                window.kardexIndexado = null;

                console.log(`⚡ Lote Kardex procesado: ${lote.length} movimiento(s) normalizados en disco y RAM.`);

                if (typeof window.actualizarCacheVentas === 'function') {
                    window.actualizarCacheVentas();
                }

                if (typeof tabActual !== 'undefined') {
                    if (tabActual === 'i-tab' && typeof filtrarInventario === 'function') {
                        filtrarInventario(true);
                    } else if ((tabActual === 'k-tab' || tabActual === 'kardex') && typeof window.filtrarKardex === 'function') {
                        window.filtrarKardex();
                    }
                }
            }, 600);
        }
    }).catch(err => console.warn("⚠️ No se pudo conectar el socket en tiempo real de Kardex:", err));
}

                            
// ==========================================
// 📦 DESCONTAR STOCK CORREGIDO (CON TIMESTAMP)
// ==========================================
function descontarStock(cod, cant) { 
    let itemOriginal = inv[cod] || {}; 
    let codMaestro = (itemOriginal.grupo && inv[itemOriginal.grupo]) ? itemOriginal.grupo : cod;
    let itemMaestro = inv[codMaestro] || itemOriginal;
    
    if (!itemMaestro) return; 
    
    // Normalizamos el objeto de stock por sucursal
    if (typeof itemMaestro.stock !== 'object' || itemMaestro.stock === null || Array.isArray(itemMaestro.stock)) {
        let stockNumerico = parseFloat(itemMaestro.stock) || parseFloat(itemMaestro.existencia) || parseFloat(itemMaestro.can) || 0;
        itemMaestro.stock = {};
        itemMaestro.stock[sucursalActual] = stockNumerico;
    }

    if (!itemMaestro.sold_without_stock) itemMaestro.sold_without_stock = {}; 
    
    let disp = Math.max(0, parseFloat(itemMaestro.stock[sucursalActual]) || 0); 
    let cantRestar = parseFloat(cant) || 0;

    if (disp >= cantRestar) { 
        itemMaestro.stock[sucursalActual] = parseFloat((disp - cantRestar).toFixed(3)); 
    } else { 
        let fal = cantRestar - disp; 
        itemMaestro.stock[sucursalActual] = 0; 
        itemMaestro.sold_without_stock[sucursalActual] = parseFloat(((parseFloat(itemMaestro.sold_without_stock[sucursalActual]) || 0) + fal).toFixed(3)); 
    } 
    
    // 🌟 MARCA DE TIEMPO OBLIGATORIA: Invalida el caché viejo de la nube
    itemMaestro.updatedAt = Date.now();
    inv[codMaestro] = itemMaestro;
    
    // Guardado directo en PocketBase
    if (typeof db !== 'undefined') {
        db.collection("inventario").doc(String(codMaestro)).set(itemMaestro)
            .then(() => console.log(`✅ Stock de [${codMaestro}] actualizado en la nube.`))
            .catch(e => console.error("❌ Error al guardar venta en la nube:", e));
    }
}
// ====================================================================
// === EL CARTERO SILENCIOSO BLINDADO (OFFLINE SYNC CORREGIDO) ===
// ====================================================================
let tiempoInactividad = 0;
let revisarPorInactividad = null;
let vaciandoMochila = false;

async function vaciarMochilaRezagada() {
    if (!navigator.onLine || vaciandoMochila) return;
    vaciandoMochila = true; 
    
    try {
        let mochila = JSON.parse(localStorage.getItem("pos_mochila")) || [];
        if (mochila.length === 0) return;

        let clientePB = typeof pb !== 'undefined' ? pb : (typeof db !== 'undefined' ? db : null);
        if (!clientePB) return;

        while (mochila.length > 0 && navigator.onLine) {
            let tarea = mochila[0];
            let colLimpia = tarea.col === 'productos' ? 'inventario' : tarea.col;
            let docId = String(tarea.id).trim();

            try {
                let record = null;
                try { 
                    record = await clientePB.collection(colLimpia).getFirstListItem(`doc_id="${docId}"`); 
                } catch(e) {
                    // 🛡️ PARCHE ANTI-DUPLICADOS: Solo ignoramos si es 404. Si es otro error (Ej. 502), abortamos el intento.
                    if (e.status !== 404) throw e; 
                }

                let dataObj = tarea.data || {};
                let limpio = typeof dataObj === 'object' ? JSON.parse(JSON.stringify(dataObj)) : {};
                delete limpio.id; delete limpio.collectionId; delete limpio.collectionName; 
                delete limpio.created; delete limpio.updated;

                let payload = {
                    doc_id: docId,
                    data: limpio
                };

                if (record) {
                    await clientePB.collection(colLimpia).update(record.id, payload);
                } else {
                    await clientePB.collection(colLimpia).create(payload);
                }

                mochila.shift(); 
                localStorage.setItem("pos_mochila", JSON.stringify(mochila));
                console.log(`✅ Cartero: Paquete rezagado sincronizado (${colLimpia} -> ${docId})`);

            } catch(e) {
                // 🛡️ PARCHE ANTI-PÉRDIDA DE DATOS
                if (e.status === 0 || e.status >= 500 || e.isAbort) {
                    console.warn(`⏳ Cartero: Servidor inestable (Error ${e.status}). Pausando envíos temporalmente para proteger datos.`);
                    break; // Detiene el bucle, NO borra la mochila, espera al próximo intento
                }
                
                console.warn(`⚠️ Cartero: Paquete descartado por error IRREVERSIBLE (formato inválido) en [${colLimpia} -> ${docId}]:`, e);
                mochila.shift(); 
                localStorage.setItem("pos_mochila", JSON.stringify(mochila));
            }
        }
    } catch(errGeneral) {
        console.error("Error general en el cartero silencioso:", errGeneral);
    } finally {
        vaciandoMochila = false; 
    }
}

setTimeout(vaciarMochilaRezagada, 1500);
setInterval(vaciarMochilaRezagada, 1800000);

function resetearContadorInactividad() {
    tiempoInactividad = 0;
    if (revisarPorInactividad) {
        clearInterval(revisarPorInactividad);
        revisarPorInactividad = null;
    }
}

window.addEventListener('load', resetearContadorInactividad);
window.addEventListener('mousemove', resetearContadorInactividad);
window.addEventListener('mousedown', resetearContadorInactividad); 
window.addEventListener('touchstart', resetearContadorInactividad);
window.addEventListener('click', resetearContadorInactividad);
window.addEventListener('keypress', resetearContadorInactividad);

setInterval(() => {
    tiempoInactividad++;
    if (tiempoInactividad >= 5 && !revisarPorInactividad) {
        vaciarMochilaRezagada();
        revisarPorInactividad = setInterval(vaciarMochilaRezagada, 60000);
    }
}, 60000); 

// ====================================================================
// === VARIABLES GLOBALES ===
// ====================================================================
let inv = {}; let ventas = []; let compras = []; let pausadas = []; let transferencias = []; let clientes = {}; let promociones = []; let movimientos = [];
let proveedores = {}; 
let usuariosData = { "Admin": { pin: "1234", tabs: ["v-tab", "c-tab", "prov-tab", "k-tab", "i-tab", "cli-tab", "pro-tab", "rec-tab", "r-tab", "u-tab", "kardex-tab"] } }; 
let configTienda = {}; 
let focusVentaIndex = -1;
let focusCompraIndex = -1;
let focusInvIndex = -1;
let currentInvKeys = [];
let timerFiltroInv;

let carV = [], carC = [], carK = [], carT = [], carR = [], tabActual = 'v-tab', forceWholesale = false, tempGranel = null;
let usuarioActual = ""; let nombreVentaActual = ""; let idTransferenciaActual = null; let telAbonoActual = "";
let provAbonoActual = ""; let provAEliminar = ""; let cliAEliminar = "";
let sucursalActual = localStorage.getItem("pos_sucursal") || "Matriz"; 
let chartBarInstance = null; let chartDeptInstance = null; let chartCajeroInstance = null; let chartHorasInstance = null;
let visorIndices = []; let currentVisorPos = -1;
let searchResultsList = [];
let focusSearchIndex = 0;
var listaSucursales = ["Matriz", "Sucursal 1", "Sucursal 2"]; 
let filtroTopActual = 'cantidad'; // Valor por defecto

// ====================================================================
// === RECUPERACIÓN DE DATOS LOCALES (Fallback) ===
// ====================================================================
try {
    let sSuc = localStorage.getItem("pos_lista_sucursales"); if(sSuc) listaSucursales = JSON.parse(sSuc);
    let sCfg = localStorage.getItem("pos_config_v11"); 
    if(sCfg) { let parsed = JSON.parse(sCfg); if(parsed.nombre) { configTienda = { "Matriz": parsed, "Sucursal 1": parsed, "Sucursal 2": parsed }; } else { configTienda = parsed; } } 
    else { let def = { nombre: "Mi Tienda", detalles: "Dirección de Ejemplo\nTeléfono: 555-555-5555", mensaje: "¡Gracias por su compra!" }; configTienda = { "Matriz": def, "Sucursal 1": def, "Sucursal 2": def }; }

    let sU = localStorage.getItem("pos_usuarios_v9"); if (sU) usuariosData = JSON.parse(sU);
    let sM = localStorage.getItem("pos_movimientos_v1"); if (sM) movimientos = JSON.parse(sM);
    let sProv = localStorage.getItem("pos_proveedores_v1"); if (sProv) proveedores = JSON.parse(sProv);

    let savedInv = localStorage.getItem("pos_precision_v6"); 
    if (savedInv) {
        inv = JSON.parse(savedInv);
        Object.values(inv).forEach(item => { if(item) { if(typeof item.stock === 'number') item.stock = { "Matriz": item.stock }; if(!item.stock) item.stock = {}; if(!item.dep) item.dep = "General"; if(!item.comp) item.comp = []; } });
    }
    let sV = localStorage.getItem("pos_ventas_v6"); if (sV) ventas = JSON.parse(sV);
    let sC = localStorage.getItem("pos_clientes_v7"); if (sC) clientes = JSON.parse(sC);
    let sPr = localStorage.getItem("pos_promociones_v8"); if (sPr) { let parsedPr = JSON.parse(sPr); promociones = Array.isArray(parsedPr) ? parsedPr : []; }
    let sP = localStorage.getItem("pos_pausadas_v6"); pausadas = sP ? JSON.parse(sP) : [];
    let sT = localStorage.getItem("pos_transferencias_v6"); if (sT) transferencias = JSON.parse(sT);

    if(!Array.isArray(ventas)) ventas = []; ventas.forEach(v => { if(!v.id) v.id = Date.now() + Math.floor(Math.random()*1000); });
} catch (e) { console.error("Error al leer datos:", e); }

// ==========================================
// ⬛ CAJA NEGRA: HISTORIAL DE VENTAS
// ==========================================
window.historialVentaActual = [];

window.registrarEventoVenta = function(accion, detalle) {
    // Capturamos la hora exacta con segundos para cruzar con las cámaras
    let horaExacta = new Date().toLocaleTimeString('es-MX', { hour12: true, hour: '2-digit', minute: '2-digit', second: '2-digit' });
    
    window.historialVentaActual.push({
        hora: horaExacta,
        accion: accion,      // Ej. "ESCANEO", "VACIADO", "PAUSA"
        detalle: detalle     // Ej. "Agregó Coca Cola 600ml", "Vació un carrito de $500"
    });
    
    // Opcional: Lo imprimimos en la consola secreta para desarrolladores
    console.log(`[${horaExacta}] 🕵️ ${accion}: ${detalle}`);
};

// Función para limpiar la caja negra cuando se cobra o se vacía la venta
window.limpiarCajaNegra = function() {
    window.historialVentaActual = [];
};
// 🔐 CANDADO DE PERMISOS PARA ALERTAS
window.puedeVerAlertaStock = function() {
    let config = window.configAlertasStock || { activa: false };
    // Aseguramos que lo lea bien, ya sea texto o booleano
    return config.activa === true || String(config.activa) === "true"; 
};
// ⚙️ CONFIGURACIÓN DE ALERTAS INTELIGENTES (Feature Flag)
window.configAlertasStock = JSON.parse(localStorage.getItem('pos_config_alertas')) || { 
    activa: false, 
    permiso: 'Admin' // Puede ser 'Admin' o 'Todos'
};
// 🧠 CACHÉ DE MÉTRICAS MULTIDISPOSITIVO (Promedio Acumulado)
window.metricasVentasCache = {};

// ====================================================================
// 🧠 CACHÉ MULTIDISPOSITIVO: MOTOR INTELIGENTE CON ESCUDO ANTI-SATURACIÓN
// ====================================================================
let timerCerebroGlobal = null;

window.actualizarCacheVentas = function() {
    // 🛑 ESCUDO BLINDADO: Si recibe 100 peticiones en menos de un segundo, 
    // cancela las 99 anteriores y solo ejecuta la última.
    if (timerCerebroGlobal) clearTimeout(timerCerebroGlobal);

    timerCerebroGlobal = setTimeout(() => {
        if (!window.historialKardex) return;
        
        let tempCache = {};
        let hoy = new Date();
        hoy.setHours(0,0,0,0); 
        
        let miSucursalBruta = typeof sucursalActual !== 'undefined' ? sucursalActual : (localStorage.getItem('sucursal_pos') || '');
        let miSucLimpia = String(miSucursalBruta).replace(/[📍]/g, '').trim().toLowerCase();

        window.historialKardex.forEach(mov => {
            let sucMovLimpia = String(mov.sucursal || '').replace(/[📍]/g, '').trim().toLowerCase();
            
            if (miSucLimpia && sucMovLimpia && sucMovLimpia !== miSucLimpia && miSucLimpia !== "todas") {
                return; 
            }

            let tipoMov = String(mov.tipo || 'VENTA').toUpperCase().trim();
            
            if (tipoMov === "VENTA" || tipoMov === "ENVÍO (SALIDA)" || tipoMov === "ENVIO (SALIDA)" || tipoMov === "TRANSFERENCIA (SALIDA)") {
                let codBruto = mov.codigo || mov.cod || mov.id_producto || '';
                let cod = String(codBruto).trim();
                
                if (!cod || cod === 'undefined') return;

                let cant = Math.abs(parseFloat(mov.cantidad || mov.can || mov.cant || 0));
                
                let fechaObj = new Date(mov.fecha || mov.created);
                if (isNaN(fechaObj.getTime()) || fechaObj.getFullYear() < 2020) { 
                    fechaObj = new Date(); 
                }
                fechaObj.setHours(0,0,0,0);
                
                if (!tempCache[cod]) {
                    tempCache[cod] = { totalVendidas: 0, primeraVenta: fechaObj };
                }
                
                tempCache[cod].totalVendidas += cant;
                
                if (fechaObj < tempCache[cod].primeraVenta) {
                    tempCache[cod].primeraVenta = fechaObj;
                }
            }
        });
        
        for (let cod in tempCache) {
            let datos = tempCache[cod];
            let diffTiempo = Math.abs(hoy - datos.primeraVenta);
            let diasTranscurridos = Math.ceil(diffTiempo / (1000 * 60 * 60 * 24));
            
            if (diasTranscurridos === 0) diasTranscurridos = 1; 
            if (diasTranscurridos > 365) diasTranscurridos = 365;
            
            datos.promedioDiario = datos.totalVendidas / diasTranscurridos;
        }
        
        window.metricasVentasCache = tempCache;
        console.log(`⚡ CEREBRO LISTO (Sucursal: ${miSucursalBruta || 'Todas'}). Rentabilidad y alertas calculadas para ${Object.keys(tempCache).length} productos.`);
        
        // Redibujar la tabla de inventario automáticamente con los colores correctos
        if (typeof tabActual !== 'undefined' && tabActual === 'i-tab' && typeof filtrarInventario === 'function') {
            filtrarInventario(true);
        }

    }, 800); // ⏱️ Espera casi 1 segundo agrupando peticiones antes de procesar
};
// Variable para frenar la saturación de cálculos
let timerKardexSocket = null;

if (typeof pb !== 'undefined') {
    pb.collection('kardex').subscribe('*', function (e) {
        if (e.action === 'create' || e.action === 'update') {
            // 1. Guardamos el movimiento en memoria al instante (operación ultraligera)
            if (!window.historialKardex) window.historialKardex = [];
            window.historialKardex.push(e.record);
            
            // 2. 🛑 FRENO DE MANO: Cancelamos ejecuciones anteriores de la ráfaga
            if (timerKardexSocket) clearTimeout(timerKardexSocket);

            // 3. Esperamos 1.2 segundos a que termine la ráfaga para calcular todo DE UN SOLO GOLPE
            timerKardexSocket = setTimeout(() => {
                if (typeof window.actualizarCacheVentas === 'function') {
                    window.actualizarCacheVentas();
                }
                
                // Solo redibujamos el inventario si el usuario está mirando esa pestaña
                if (typeof tabActual !== 'undefined' && tabActual === 'i-tab' && typeof filtrarInventario === 'function') {
                    filtrarInventario(true);
                }
            }, 1200);
        }
    }).catch(err => console.log("Error socket", err));
}
window.recalcularKardexCalculadoLocal = async function(codigoFiltro = null, sucursalFiltro = null) {
    if (window._recalculandoKardex) return;
    if (!navigator.onLine || typeof pb === 'undefined' || !window.dbLocal?.kardex) return;

    const negocioId = pb?.authStore?.model?.negocio_id || localStorage.getItem('pos_negocio_id_saas');
    if (!negocioId) return;

    window._recalculandoKardex = true;

    const obtenerTsExacto = (m) => {
        if (typeof m.timestamp_ms === 'number' && m.timestamp_ms > 0) return m.timestamp_ms;
        const idStr = String(m.doc_id || m.id || '');
        if (/^\d{13}/.test(idStr)) return parseInt(idStr.substring(0, 13), 10);
        if (m.created) {
            const t = new Date(m.created).getTime();
            if (!isNaN(t)) return t;
        }
        return Number(m._ts) || 0;
    };

    try {
        const locales = await dbLocal.kardex.toArray();
        const paresARevisar = new Map();

        locales.forEach(k => {
            if (!k || (!k.calculado_local && !k.origen_calculado_local)) return;
            const cod = String(k.codigo || '').trim();
            const suc = String(k.sucursal || '').replace(/📍/g, '').trim();
            if (!cod || !suc) return;
            if (codigoFiltro && cod !== String(codigoFiltro).trim()) return;
            if (sucursalFiltro && suc.toLowerCase() !== String(sucursalFiltro).replace(/📍/g, '').trim().toLowerCase()) return;
            paresARevisar.set(`${cod}::${suc.toLowerCase()}`, { cod, suc });
        });

        if (paresARevisar.size === 0) return;

        for (const { cod, suc } of paresARevisar.values()) {
            const codEsc = cod.replace(/"/g, '\\"');
            const resPB = await pb.collection('kardex').getList(1, 150, {
                filter: `negocio_id = "${negocioId}" && data.codigo = "${codEsc}"`,
                sort: '-created',
                requestKey: null
            }).catch(() => ({ items: [] }));

            const mapaMovs = new Map();
            const sucNorm = suc.toLowerCase();

            (resPB.items || []).forEach(r => {
                const d = (r.data && typeof r.data === 'object') ? { ...r.data } : { ...r };
                const docId = String(r.doc_id || d.doc_id || d.id || r.id).trim();
                if (!docId) return;
                if (String(d.sucursal || '').replace(/📍/g, '').trim().toLowerCase() !== sucNorm) return;
                d.id = docId;
                d.doc_id = docId;
                d.pb_record_id = r.id;
                d.created = r.created;
                mapaMovs.set(docId, d);
            });

            locales.forEach(loc => {
                if (String(loc.codigo || '').trim() !== cod) return;
                if (String(loc.sucursal || '').replace(/📍/g, '').trim().toLowerCase() !== sucNorm) return;
                const docId = String(loc.doc_id || loc.id).trim();
                const previo = mapaMovs.get(docId);
                mapaMovs.set(docId, previo ? { ...previo, ...loc, pb_record_id: previo.pb_record_id } : { ...loc });
            });

            const cadena = Array.from(mapaMovs.values()).sort((a, b) => obtenerTsExacto(a) - obtenerTsExacto(b));
            if (cadena.length === 0) continue;

            let stockCorriente = null;
            let huboCambios = false;

            for (let i = 0; i < cadena.length; i++) {
                let mov = cadena[i];
                const cant = parseFloat(mov.cantidad) || 0;

                if (stockCorriente === null) {
                    if (!mov.calculado_local) {
                        stockCorriente = parseFloat(mov.stock_despues);
                        continue;
                    } else {
                        stockCorriente = parseFloat(mov.stock_antes) || 0;
                    }
                }

                if (mov.calculado_local || mov.origen_calculado_local) {
                    const nuevoAntes = parseFloat(stockCorriente.toFixed(3));
                    const nuevoDespues = parseFloat((nuevoAntes + cant).toFixed(3));
                    const cambioNumeros = Math.abs((parseFloat(mov.stock_antes) || 0) - nuevoAntes) > 0.0001
                        || Math.abs((parseFloat(mov.stock_despues) || 0) - nuevoDespues) > 0.0001;

                    if (cambioNumeros || mov.calculado_local) {
                        if (cambioNumeros) {
                            mov.recalculado_de = `${mov.stock_antes} → ${mov.stock_despues}`;
                        }
                        mov.stock_antes = nuevoAntes;
                        mov.stock_despues = nuevoDespues;
                        mov.calculado_local = false;
                        mov.sync_pendiente = false;
                        huboCambios = true;

                        if (typeof window.preprocesarMovimientoKardex === 'function') {
                            mov = window.preprocesarMovimientoKardex(mov) || mov;
                        }
                        await dbLocal.kardex.put(mov).catch(() => {});

                        if (Array.isArray(window.historialKardex)) {
                            const idxH = window.historialKardex.findIndex(x => String(x.doc_id || x.id) === String(mov.doc_id));
                            if (idxH !== -1) window.historialKardex[idxH] = mov;
                        }

                        const { sync_pendiente, pb_record_id, _ts, _txt, _suc, ...limpioPB } = mov;
                        const payloadK = {
                            negocio_id: negocioId,
                            doc_id: mov.doc_id,
                            stock_antes: nuevoAntes,
                            stock_despues: nuevoDespues,
                            data: limpioPB
                        };

                        if (pb_record_id && pb_record_id.length === 15) {
                            await pb.collection('kardex').update(pb_record_id, payloadK, { requestKey: null }).catch(() => {});
                        } else {
                            await pb.collection('kardex').create(payloadK, { requestKey: null }).catch(() => {});
                        }
                    }
                    stockCorriente = nuevoDespues;
                } else {
                    stockCorriente = parseFloat(mov.stock_despues);
                }
            }

            if (huboCambios && stockCorriente !== null && window.inv && window.inv[cod]) {
                if (!window.inv[cod].stock || typeof window.inv[cod].stock !== 'object') window.inv[cod].stock = {};
                window.inv[cod].stock[suc] = stockCorriente;
                window.inv[cod].updatedAt = Date.now();
                window.inv[cod].sync_pendiente = false;

                if (window.dbLocal?.productos) await dbLocal.productos.put(window.inv[cod]).catch(() => {});
                try { localStorage.setItem("pos_precision_v6", JSON.stringify(window.inv)); } catch (_) {}

                const { pb_id, sync_pendiente, ...restoP } = window.inv[cod];
                const dataP = typeof limpiarProductoParaNube === 'function' ? limpiarProductoParaNube(restoP) : restoP;
                if (pb_id && pb_id.length === 15) {
                    await pb.collection('inventario').update(pb_id, { negocio_id: negocioId, doc_id: cod, data: dataP }, { requestKey: null }).catch(() => {});
                }
            }
        }

        if (typeof window.ejecutarFiltradoKardex === 'function') window.ejecutarFiltradoKardex();
        if (typeof renderI === 'function') renderI();
    } catch (e) {
        console.warn("⚠️ Error recalculando Kardex local:", e);
    } finally {
        window._recalculandoKardex = false;
    }
};

// ====================================================================
// 🧠 CEREBRO DE PRONÓSTICO Y RENTABILIDAD (CON ESCUDO DE MEMORIA)
// ====================================================================

// ====================================================================
// 🧠 CEREBRO DE PRONÓSTICO Y RENTABILIDAD (PODA INTELIGENTE DE RAM)
// ====================================================================

window.cargarKardexLocal = async function() {
    if (!window.dbLocal || !dbLocal.kardex) return;

    try {
        let datosCargados = await dbLocal.kardex.toArray();
        
        // 🛡️ REPARADOR AUTOMÁTICO: Si el disco local está vacío, descarga por lotes regulados
        if (datosCargados.length === 0 && navigator.onLine && typeof pb !== 'undefined') {
            console.log("☁️ Historial de Kardex vacío. Descargando recientes (Modo Seguro)...");
            
            let pagina = 1;
            let totalPaginas = 1;
            let listaKardexCompleta = [];

            try {
                while (pagina <= totalPaginas) {
                    let res = await pb.collection('kardex').getList(pagina, 200, {
                        sort: '-created',
                        requestKey: null
                    }).catch(err => {
                        console.warn(`⚠️ Error en lote ${pagina} de Kardex:`, err);
                        return null;
                    });

                    if (!res || !res.items || res.items.length === 0) break;

                    totalPaginas = res.totalPages;
                    if (totalPaginas > 15) {
                        totalPaginas = 15; // Máximo 3,000 registros
                    }

                    let loteLimpio = res.items.map(r => {
                        let d = (r.data && typeof r.data === 'object') ? r.data : r;
                        d.id = r.doc_id || r.id || d.id;
                        return d;
                    });

                    await dbLocal.kardex.bulkPut(loteLimpio).catch(() => {});
                    listaKardexCompleta.push(...loteLimpio);

                    pagina++;
                    await new Promise(resolve => setTimeout(resolve, 60));
                }

                datosCargados = listaKardexCompleta;
                console.log(`✅ Kardex blindado exitosamente: ${listaKardexCompleta.length} registros listos.`);

            } catch (errPB) {
                console.warn("⚠️ Error bajando Kardex maestro:", errPB);
            }
        }

        // 🚀 PODA DE ORO: Si hay más de 3,000 registros acumulados, nos quedamos solo con los 3,000 más nuevos
        if (datosCargados.length > 3000) {
            console.log(`🧹 Poda de velocidad: Reduciendo Kardex de ${datosCargados.length} a los 3,000 más recientes...`);
            
            let fnTiempo = typeof obtenerMsKardex === 'function' 
                ? obtenerMsKardex 
                : (item => new Date(item.fecha || item.created || 0).getTime() || 0);

            datosCargados.sort((a, b) => fnTiempo(b) - fnTiempo(a));
            datosCargados = datosCargados.slice(0, 3000);

            // Saneamos la base de datos local para que nunca más vuelva a pesar 175 mil filas
            await dbLocal.kardex.clear().catch(() => {});
            await dbLocal.kardex.bulkPut(datosCargados).catch(() => {});
        }

        window.historialKardex = datosCargados;
        console.log(`🧠 Inteligencia lista: ${window.historialKardex.length} movimientos recientes procesados.`);
        
        // Construcción de promedios ultrarrápida (ahora sobre 3,000 registros, no 175,000)
        if (typeof window.actualizarCacheVentas === 'function') {
            window.actualizarCacheVentas();
        }
        
    } catch (e) { 
        console.warn("Error leyendo Kardex local", e); 
    }
};

// Arranque desfasado para evitar colisión con el inventario
setTimeout(() => {
    window.cargarKardexLocal();
}, 2500);
(function() {
    if (typeof window.renderizarFilasKardex !== 'function' || window._badgeKardexActivo) return;
    window._badgeKardexActivo = true;

    const renderOriginal = window.renderizarFilasKardex;
    window.renderizarFilasKardex = function(lista) {
        const res = renderOriginal.apply(this, arguments);
        const filas = document.querySelectorAll('#kardex-tab tbody tr');

        filas.forEach((tr, idx) => {
            const mov = Array.isArray(lista) ? lista[idx] : null;
            if (!mov || !mov.calculado_local) return;

            const celdaMov = tr.cells && tr.cells[2]; // Columna "Movimiento"
            if (celdaMov && !celdaMov.querySelector('.badge-calculado-local')) {
                celdaMov.insertAdjacentHTML(
                    'beforeend',
                    `<div class="badge-calculado-local" style="margin-top:4px;">
                        <span style="background:#fff3cd; color:#856404; border:1px solid #ffeeba; padding:1px 6px; border-radius:6px; font-size:10px; font-weight:bold;">
                            🧮 Calculado local
                        </span>
                    </div>`
                );
            }
        });

        return res;
    };
})();
// 2. La fórmula matemática mejorada (Ahora detecta stock en 0 o negativos)
window.evaluarRiesgoAgotamiento = function(productoId, stockActual) {
    let p = typeof inv !== 'undefined' ? inv[productoId] : null;
    
    // Si no tiene registros de ventas recientes, hay stock para siempre
    if (!p || !p.mes_registro) return 999;

    let mesHoy = (typeof getFechaLocal === 'function') ? getFechaLocal().slice(0, 7) : new Date().toISOString().slice(0, 7);
    let totalReciente = 0;
    let diasDivisor = 30; // Promedio base de 1 mes

    if (p.mes_registro === mesHoy) {
        totalReciente = (parseFloat(p.ventas_mes_anterior) || 0) + (parseFloat(p.ventas_mes_actual) || 0);
        let diaDeHoy = new Date().getDate();
        diasDivisor = 30 + diaDeHoy; // Ampliamos la ventana de días
    } else {
        totalReciente = 0; // Muerto
    }

    if (totalReciente <= 0) return 999; 

    let ventasPorDia = totalReciente / diasDivisor;
    let stockNum = parseFloat(stockActual) || 0;
    
    if (stockNum <= 0) return 0; 

    // Esperanza de vida
    let diasRestantes = stockNum / ventasPorDia;
    return parseFloat(diasRestantes.toFixed(1)); 
};
function guardarConfigAlertas() {
    let checkActiva = document.getElementById('check_alerta_stock');
    let selectPermiso = document.getElementById('select_permiso_alerta');
    
    if (checkActiva && selectPermiso) {
        window.configAlertasStock.activa = checkActiva.checked;
        window.configAlertasStock.permiso = selectPermiso.value;
        localStorage.setItem('pos_config_alertas', JSON.stringify(window.configAlertasStock));
        
        // Mostrar mensaje de éxito
        console.log("✅ Configuración de alertas guardada:", window.configAlertasStock);
        alert("Configuración de alertas guardada exitosamente.");
        
        // Si tienes una función para refrescar el inventario, llámala aquí. Ej: if(typeof renderI === 'function') renderI();
    }
}
// ====================================================================
// === LISTENERS EN TIEMPO REAL (NUBE ☁️) ===
// ====================================================================

// 📡 RADAR DE INVENTARIO EN TIEMPO REAL (CON FILTRO DE PRIORIDAD LOCAL)
// ====================================================================
// 📦 CARGADOR RELÁMPAGO Y RADAR DE INVENTARIO (OFFLINE-FIRST)
// ====================================================================
window.inv = window.inv || {};

// 2. RADAR DE INVENTARIO (Blindado para respetar el código de barras)
if (!window.radarInventarioActivo && typeof db !== 'undefined') {
    window.radarInventarioActivo = true;

    db.collection("inventario").onSnapshot((querySnapshot) => {
        let actualizadosArray = []; 
        
        querySnapshot.docChanges().forEach((change) => { 
            let doc = change.doc;
            
            datosNube.id = idLimpio; // Fijamos el código 750... permanentemente

            const rawLocal = (window.inv && window.inv[idLimpio]) ? window.inv[idLimpio] : null;
            if (rawLocal) {
                // 1. No pisar un producto con ventas o devoluciones pendientes de subir
                if (rawLocal.sync_pendiente === true) return;

                // 2. Respetar la versión en RAM si tiene una marca de tiempo más reciente que la nube
                const tsRAM = Number(rawLocal.updatedAt) || 0;
                const tsNube = Number(datosNube.updatedAt) || 0;
                if (tsRAM > tsNube && tsNube > 0) return;
            }

            if (window.inv) inv[idLimpio] = datosNube; 
            actualizadosArray.push(datosNube);
        });
        
        if (actualizadosArray.length > 0) {
            if (window.dbLocal && dbLocal.productos) {
                let arrayFiltrado = actualizadosArray.filter(p => p && p.id && String(p.id).trim() !== '' && p.id !== 'undefined');
                if (arrayFiltrado.length > 0) {
                    dbLocal.productos.bulkPut(arrayFiltrado).catch(()=>{});
                }
            }
            
            console.log(`☁️🔄💾 Inventario sincronizado: ${actualizadosArray.length} producto(s) modificado(s).`);


            if (typeof tabActual !== 'undefined' && tabActual === 'i-tab' && typeof renderI === 'function') {
                renderI(); 
            }
        }
    }, (error) => {
        window.radarInventarioActivo = false;
    });
}
// Usuarios
db.collection("usuarios").onSnapshot((querySnapshot) => {
    usuariosData = {};
    querySnapshot.forEach((doc) => { usuariosData[doc.id] = doc.data(); });
   if (!usuariosData["Admin"]) usuariosData["Admin"] = { pin: "1234", tabs: ["v-tab", "c-tab", "prov-tab", "k-tab", "i-tab", "cli-tab", "pro-tab", "r-tab", "u-tab", "kardex-tab"] };
    if (typeof initLoginSelect === 'function') initLoginSelect();
    if (typeof renderUsuarios === 'function') renderUsuarios();
});

// Sucursales
db.collection("config").doc("sucursales").onSnapshot((doc) => {
    if (doc.exists && doc.data().lista && doc.data().lista.length > 0) listaSucursales = doc.data().lista; 
    else listaSucursales = ["Matriz"];
    localStorage.setItem("pos_lista_sucursales", JSON.stringify(listaSucursales));
    if (typeof renderGestSucursales === 'function') renderGestSucursales();
    if (typeof actualizarSelectsSucursales === 'function') actualizarSelectsSucursales();
}, (error) => console.warn("⚠️ No hay internet. Usando sucursales locales."));

// Clientes
db.collection("clientes").onSnapshot((querySnapshot) => {
    clientes = {};
    querySnapshot.forEach((doc) => { clientes[doc.id] = doc.data(); });
    
    // 💾 PARCHE 1: Respaldo inmediato en disco duro (Offline)
    localStorage.setItem("pos_clientes_v7", JSON.stringify(clientes));
    
    actualizarSelectClientesCobro();
    if (tabActual === 'cli-tab') renderClientes();
});
// Proveedores
db.collection("proveedores").onSnapshot((querySnapshot) => {
    proveedores = {};
    querySnapshot.forEach((doc) => { proveedores[doc.id] = doc.data(); });
    localStorage.setItem("pos_proveedores_v1", JSON.stringify(proveedores));
    if (tabActual === 'prov-tab') renderProveedores();
});

// Movimientos
db.collection("movimientos").onSnapshot((querySnapshot) => {
    movimientos = [];
    querySnapshot.forEach((doc) => { movimientos.push(doc.data()); });
    movimientos.sort((a,b) => a.id - b.id);
    if (tabActual === 'r-tab') renderCorte();
});

// 🚀 RADAR SUAVE DE VENTAS (Descarga paginada por lotes hacia IndexedDB)
async function iniciarRadarVentasVeloz() {
    if (window.descargaVentasEnProceso) return;
    window.descargaVentasEnProceso = true;

    try {
        if (typeof pb === 'undefined') return;
        console.log("☁️ Descargando ventas recientes (Modo Suave)...");

        // 🛡️ 1. Obtener negocio_id de forma segura (authStore o localStorage)
        let miNegocioId = (pb.authStore?.isValid && pb.authStore.model?.negocio_id)
            ? pb.authStore.model.negocio_id 
            : localStorage.getItem('pos_negocio_id_saas');

        // 2. Fecha límite (últimos 3 días normalizada para PocketBase)
        let fechaLimite = new Date();
        fechaLimite.setDate(fechaLimite.getDate() - 3);

        let fAno = fechaLimite.getFullYear();
        let fMes = String(fechaLimite.getMonth() + 1).padStart(2, '0');
        let fDia = String(fechaLimite.getDate()).padStart(2, '0');
        let fechaString = `${fAno}-${fMes}-${fDia} 00:00:00`;

        // 🛡️ 3. Construir filtro estricto por fecha y negocio
        let filtroVentas = `created >= '${fechaString}'`;
        if (miNegocioId) {
            filtroVentas += ` && negocio_id = "${miNegocioId}"`;
        }

        let pagina = 1;
        let totalPaginas = 1;
        let todasLasVentas = [];
        
        // 🛡️ TOPE DE SEGURIDAD: Máximo 30 páginas (3,000 ventas). Evita picos de RAM en PikaPods
        const LIMITE_MAX_PAGINAS = 30;

        // 4. Descarga controlada página por página de 100 en 100
        while (pagina <= totalPaginas && pagina <= LIMITE_MAX_PAGINAS) {
            let res = await pb.collection('ventas').getList(pagina, 100, {
                filter: filtroVentas,
                sort: '-created',
                requestKey: null
            }).catch(err => {
                console.warn(`⚠️ Error en lote ${pagina} de ventas:`, err);
                return null;
            });

            if (!res || !res.items || res.items.length === 0) break;

            totalPaginas = res.totalPages;

            let loteProcesado = res.items.map(r => {
                let data = (r && r.data) ? r.data : r;
                if (typeof data === 'string') {
                    try { data = JSON.parse(data); } catch(e) {}
                }
                if (data && typeof data === 'object') {
                    data.id = r.doc_id || r.id || data.id;
                    data.sync_pendiente = false; // Mantiene apagada la resincronización innecesaria
                }
                return data;
            }).filter(v => v && v.id);

            // Proteger tickets locales con devoluciones/cambios pendientes (Disco y RAM)
            const mapaPendientesLocal = {};
            if (window.dbLocal && dbLocal.ventas) {
                const pendLocal = await dbLocal.ventas.filter(v => v.sync_pendiente === true).toArray();
                pendLocal.forEach(v => { mapaPendientesLocal[String(v.id)] = v; });
            }

            const loteSeguro = loteProcesado.filter(v => !mapaPendientesLocal[String(v.id)]);
            if (window.dbLocal && dbLocal.ventas && loteSeguro.length > 0) {
                await dbLocal.ventas.bulkPut(loteSeguro).catch(() => {});
            }

            const loteParaRAM = loteProcesado.map(v => mapaPendientesLocal[String(v.id)] || v);
            todasLasVentas.push(...loteParaRAM);
            pagina++;

            // Pausa de 80ms para ceder CPU al servidor
            await new Promise(resolve => setTimeout(resolve, 80));
        }

        if (todasLasVentas.length > 0) {
            window.ventas = todasLasVentas; // Arreglo completo sin recortar para que el corte no falle
            console.log(`✅ ${todasLasVentas.length} ventas descargadas y aseguradas en disco.`);
            
            setTimeout(() => {
                if (typeof window.ejecutarConsolidadorFantasma === 'function') {
                    window.ejecutarConsolidadorFantasma();
                }
            }, 2000);

            if (typeof renderCorte === 'function') renderCorte();
        }

    } catch (err) {
        console.warn("⚠️ Radar ventas pausado:", err);
    } finally {
        window.descargaVentasEnProceso = false;
    }
}
// Arranque desfasado para no chocar con el inicio de la app
setTimeout(() => {
    iniciarRadarVentasVeloz();
}, 4000);
// 🛑 Función para apagarlo cuando el usuario cierre sesión (para tu botón de salir/logout)
window.detenerRadarTransferencias = function() {
    if (window.intervaloRadar) {
        clearInterval(window.intervaloRadar);
        window.intervaloRadar = null;
        console.log("🛑 Radar de Transferencias apagado.");
    }
};

// Compras (Radar Inmune a pérdida de IDs en PikaPod)
db.collection("compras").onSnapshot((querySnapshot) => {
    let nuevasCompras = [];
    
    querySnapshot.forEach((doc) => { 
        let data = typeof doc.data === 'function' ? doc.data() : doc;
        if (data) {
            // 🛡️ REPARACIÓN MÁGICA: Si PikaPod borró el ID, se lo inyectamos de vuelta a la fuerza
            data.id = data.id || data.doc_id || doc.id;
            data.doc_id = data.doc_id || doc.id;
            nuevasCompras.push(data);
        }
    });
    
    compras = nuevasCompras.sort((a,b) => a.id - b.id);
    try { localStorage.setItem("pos_compras_local", JSON.stringify(compras)); } catch(e){}
    
    if (document.getElementById('modalVisorCompras') && document.getElementById('modalVisorCompras').style.display === 'block') {
        if(typeof filtrarVisorCompras === 'function') filtrarVisorCompras();
    }
});

// Transferencias (Radar Inmune a pérdida de IDs en PikaPod)
db.collection("transferencias").onSnapshot((querySnapshot) => {
    let nuevasTransferencias = [];
    
    querySnapshot.forEach((doc) => { 
        let data = typeof doc.data === 'function' ? doc.data() : doc;
        if (data) {
            // 🛡️ REPARACIÓN MÁGICA: Si PikaPod borró el ID del JSON, se lo inyectamos de vuelta a la fuerza
            data.id = data.id || data.doc_id || doc.id;
            data.doc_id = data.doc_id || doc.id;
            nuevasTransferencias.push(data);
        }
    });
    
    transferencias = nuevasTransferencias.sort((a,b) => a.id - b.id);
    try { localStorage.setItem("pos_transferencias_v6", JSON.stringify(transferencias)); } catch(e){}
    
    if (typeof actualizarContadorRecepciones === 'function') actualizarContadorRecepciones();
    
    // Si tienes la ventana de envíos abierta, que se refresque solita y le quite lo "Corrupto"
    let modal = document.getElementById('modalListRecepciones');
    if (modal && (modal.style.display === 'block' || modal.style.display === 'flex')) {
        if (typeof renderListaRecepciones === 'function') renderListaRecepciones();
    }
});
// Compras Pausadas
let comprasPausadas = JSON.parse(localStorage.getItem('pos_compras_pausadas')) || [];
db.collection("compras_pausadas").onSnapshot((querySnapshot) => {
    comprasPausadas = [];
    querySnapshot.forEach((doc) => { comprasPausadas.push(doc.data()); });
    localStorage.setItem('pos_compras_pausadas', JSON.stringify(comprasPausadas));
    if (typeof actualizarBadgeComprasPausadas === 'function') actualizarBadgeComprasPausadas();
});


// =========================================================
// 🟢 RADAR ÚNICO DE VENTAS PAUSADAS
// CONSERVA TODAS LAS SUCURSALES
// =========================================================
db.collection("pausadas").onSnapshot((querySnapshot) => {
    // console.log("📡 RADAR PAUSADAS ACTIVADO");
    
    let nuevasPausadas = [];
    if (!querySnapshot) return;

    querySnapshot.forEach((doc) => {
        let venta = typeof doc.data === "function" ? doc.data() : doc;
        if (!venta) return;
        
        // Blindaje de seguridad para asegurar que el ID siempre exista
        if (!venta.id) venta.id = doc.id;
        
        nuevasPausadas.push(venta);
    });

    // 🌟 1. RESTAURAMOS EL PUENTE
    pausadas = nuevasPausadas;

    // 🌟 2. GUARDAMOS EL RESPALDO LOCAL
    localStorage.setItem("pos_pausadas_v6", JSON.stringify(pausadas));

    // 🌟 3. AVISAMOS A LA PANTALLA QUE ACTUALICE EL CONTADOR
    if (typeof actualizarContadorPausadas === 'function') {
        actualizarContadorPausadas();
    }

    // 🌟 4. SI EL MODAL ESTÁ ABIERTO, LO REDIBUJAMOS EN TIEMPO REAL
    let modal = document.getElementById('modalPausadas');
    if (modal && modal.style.display === 'block' && typeof abrirPausadas === 'function') {
        // Ejecutamos abrirPausadas() pasivamente para que aplique los filtros de sucursal
        let sucLimpia = String(typeof sucursalActual !== 'undefined' ? sucursalActual : '').replace(/📍/g, '').trim();
        pausadasFiltradas = pausadas.filter(p => {
            if(!p || p.nom === "FANTASMA") return false;
            if(!p.sucursal) return true;
            return (String(p.sucursal).replace(/📍/g, '').trim() === sucLimpia);
        });
        if (typeof renderTablaPausadas === 'function') renderTablaPausadas();
    }
});
// Configuración de Ticket
db.collection("config").doc("ticket").onSnapshot((doc) => {
    if (doc.exists) {
        configTienda = doc.data();
        localStorage.setItem("pos_config_v11", JSON.stringify(configTienda));
        if (typeof cargarConfigEnUI === 'function') cargarConfigEnUI();
    }
});

// Promociones
db.collection("promociones").onSnapshot((querySnapshot) => {
    promociones = [];
    querySnapshot.forEach((doc) => { promociones.push(doc.data()); });
    localStorage.setItem("pos_promociones_v8", JSON.stringify(promociones));
    renderPromos(); 
});
// ====================================================================
// 📡 RADAR DE KARDEX EN TIEMPO REAL Y DIBUJADO
// ====================================================================

// 1. EL RADAR (Sincronización segura)
// 🕒 Conversor exacto de fechas y horas para el Kardex
function obtenerMsKardex(reg) {
    if (!reg) return 0;
    if (reg.timestamp && !isNaN(reg.timestamp)) return Number(reg.timestamp);

    let f = String(reg.fecha || '').trim();
    let h = String(reg.hora || '').trim();
    if (!f) return parseInt(reg.id, 10) || 0;

    // Normalizar DD/MM/AAAA a AAAA-MM-DD
    if (f.includes('/')) {
        let partes = f.split('/');
        if (partes.length === 3) {
            if (partes[2].length === 4) f = `${partes[2]}-${partes[1].padStart(2, '0')}-${partes[0].padStart(2, '0')}`;
            else if (partes[0].length === 4) f = `${partes[0]}-${partes[1].padStart(2, '0')}-${partes[2].padStart(2, '0')}`;
        }
    }

    // Normalizar formato de hora (detecta a.m. / p.m. o formato 24h)
    let esPM = /p\.?\s*m\.?/i.test(h);
    let esAM = /a\.?\s*m\.?/i.test(h);
    let match = h.match(/(\d{1,2}):(\d{1,2})(?::(\d{1,2}))?/);
    let horaFinal = "00:00:00";

    if (match) {
        let hh = parseInt(match[1], 10);
        let mm = match[2] || "00";
        let ss = match[3] || "00";
        if (esPM && hh < 12) hh += 12;
        if (esAM && hh === 12) hh = 0;
        horaFinal = `${String(hh).padStart(2, '0')}:${mm}:${ss}`;
    }

    let t = Date.parse(`${f}T${horaFinal}`);
    return !isNaN(t) ? t : (parseInt(reg.id, 10) || 0);
}

// 1. EL RADAR (Sincronización segura)
if (window.radarKardexActivo) {
    console.warn("⚠️ El radar de Kardex ya estaba activo. Evitando clonación.");
} else {
    window.radarKardexActivo = true; 
    window.historialKardex = [];

    if (typeof db !== 'undefined' && typeof pb === 'undefined') {
        db.collection("kardex").onSnapshot(async (querySnapshot) => {
            let tempKardex = [];
            
            querySnapshot.forEach((doc) => { 
                let data = typeof doc.data === 'function' ? doc.data() : doc;
                data.id = data.id || doc.id || (Date.now() + "_" + Math.random());
                tempKardex.push(data); 
            });
            
            // 🌟 Ordenamiento exacto por fecha y hora real (más reciente primero)
            tempKardex.sort((a, b) => obtenerMsKardex(b) - obtenerMsKardex(a));
            
            // 🛑 Conservamos los 200 más recientes (los de hoy y días cercanos)
            let kardexReciente = tempKardex.slice(0, 200);
            window.historialKardex = kardexReciente;
            
            /// Guardado ligero en IndexedDB
            if (window.dbLocal && dbLocal.kardex) {
                dbLocal.kardex.bulkPut(kardexReciente).catch(err => console.warn("⚠️ Error guardando Kardex local:", err));
            }
            
            console.log("📊 Historial de Kardex listo. Registros activos:", window.historialKardex.length);
            
            // 🛑 ESCUDO: Solo filtrar y gastar CPU si el usuario tiene abierta la pestaña de Kardex
            if (typeof window.filtrarKardex === 'function' && typeof tabActual !== 'undefined' && (tabActual === 'k-tab' || tabActual === 'kardex')) {
                clearTimeout(window.timerRadarKardexUI);
                window.timerRadarKardexUI = setTimeout(() => {
                    window.filtrarKardex(); 
                }, 300);
            }
        }, (error) => {
            console.warn("⚠️ Error en radar Kardex:", error);
            window.radarKardexActivo = false;
        });
    }
}
// ====================================================================
// 📊 MOTOR KÁRDEX ULTRA-VELOZ CON CARGA PROGRESIVA (+50 / +100)
// ====================================================================
let timerDebounceKardex = null;
let kardexIndexado = null;
window.kardexLimiteActual = 100;
let ultimosResultadosKardex = [];

window.obtenerNegocioIdActual = function() {
    return (typeof pb !== 'undefined' && pb.authStore?.model?.negocio_id)
        || localStorage.getItem('pos_negocio_id_saas')
        || localStorage.getItem('pos_negocio_id')
        || '';
};

window.llaveUnicaKardex = function(k) {
    if (!k) return '';
    const normStr = (t) => String(t || '').toUpperCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim();
    const d = (k.data && typeof k.data === 'object') ? k.data : k;

    const docId = String(d.doc_id || k.doc_id || '').trim();
    // Si tiene un doc_id con formato timestamp_random (ej. 1798465170693_92000), es único por movimiento
    if (docId && docId.includes('_')) {
        return `DOC|${docId}`;
    }

    const folio = String(d.id_venta || d.folio || d.ref || d.referencia || '').trim();
    const cod = String(d.codigo || d.cod || '').trim();
    const tipo = normStr(d.tipo || '');
    const suc = normStr(d.sucursal || '');
    const cant = Number(parseFloat(d.cantidad) || 0).toFixed(3);
    const fecha = String(d.fecha || '').trim();
    const hora = String(d.hora || '').trim();

    if (folio && cod) {
        return `F|${folio}|${cod}|${tipo}|${suc}|${cant}|${hora}`;
    }
    if (cod && fecha && hora) {
        const sA = (d.stock_antes !== undefined && d.stock_antes !== null && d.stock_antes !== '')
            ? Number(parseFloat(d.stock_antes)).toFixed(3) : '';
        const sD = (d.stock_despues !== undefined && d.stock_despues !== null && d.stock_despues !== '')
            ? Number(parseFloat(d.stock_despues)).toFixed(3) : '';
        return `H|${cod}|${tipo}|${suc}|${fecha}|${hora}|${cant}|${sA}|${sD}`;
    }
    return `ID|${String(docId || d.id || k.id || '')}`;
};

window.normalizarRegistroKardex = function(raw, desdeNube = false) {
    if (!raw) return null;

    // 1. Desempacar si viene envuelto en { id, doc_id, data: {...} } desde PocketBase / Realtime
    let base = (raw.data && typeof raw.data === 'object') ? { ...raw.data } : { ...raw };
    if (typeof raw.data === 'string') {
        try { base = { ...JSON.parse(raw.data) }; } catch (_) {}
    }
    delete base.data; // Evitar anidamientos residuales

    // 2. Unificar SIEMPRE id = doc_id para que IndexedDB no cree mellizos con el pb_id de 15 letras
    const pbId = (raw.collectionId || (desdeNube && String(raw.id || '').length === 15 && !String(raw.id).includes('_')))
        ? String(raw.id)
        : (base.pb_id || raw.pb_id || '');

    const idCanonico = String(base.doc_id || raw.doc_id || base.id || raw.id || '').trim();
    if (!idCanonico) return null;

    base.id = idCanonico;
    base.doc_id = idCanonico;
    if (pbId) base.pb_id = pbId;
    if (raw.created || base.created) base.created = raw.created || base.created;
    if (raw.updated || base.updated) base.updated = raw.updated || base.updated;

    if (desdeNube) {
        base.sync_pendiente = false;
    } else if (base.sync_pendiente === undefined) {
        base.sync_pendiente = false;
    }

    return preprocesarMovimientoKardex(base, true);
};

function preprocesarMovimientoKardex(k, forzarRecalculo = false) {
    if (!k) return k;
    if (k.data && typeof k.data === 'object') {
        return window.normalizarRegistroKardex(k, true);
    }
    if (!forzarRecalculo && k._ts && k._ts > 0 && k._txt !== undefined) return k;

    let ts = Number(k.timestamp_ms) || 0;

    if (!ts && k.fecha) {
        let str = String(k.fecha).trim();
        let y, m, d;
        if (str.includes('-')) {
            let p = str.split('-');
            y = parseInt(p[0], 10); m = parseInt(p[1], 10) - 1; d = parseInt(p[2], 10);
        } else if (str.includes('/')) {
            let p = str.split('/');
            d = parseInt(p[0], 10); m = parseInt(p[1], 10) - 1; y = parseInt(p[2], 10);
        }
        if (y && !isNaN(d)) {
            let hh = 0, mm = 0, ss = 0;
            if (k.hora) {
                let hRaw = String(k.hora).toLowerCase().trim();
                let esPM = hRaw.includes('p.m') || hRaw.includes('pm') || hRaw.includes('p. m');
                let esAM = hRaw.includes('a.m') || hRaw.includes('am') || hRaw.includes('a. m');
                let limpia = hRaw.replace(/[^\d:]/g, '');
                let hPartes = limpia.split(':');
                hh = parseInt(hPartes[0], 10) || 0;
                mm = parseInt(hPartes[1], 10) || 0;
                ss = parseInt(hPartes[2], 10) || 0;
                if (esPM && hh < 12) hh += 12;
                if (esAM && hh === 12) hh = 0;
            }
            ts = new Date(y, m, d, hh, mm, ss, 0).getTime();
        }
    }

    if (!ts && k.created) {
        let parsed = Date.parse(String(k.created).replace(' ', 'T'));
        if (!isNaN(parsed)) ts = parsed;
    }

    k._ts = ts || 0;
    k._txt = `${k.codigo || ''} ${k.nombre || ''} ${k.tipo || ''} ${k.cajero || ''} ${k.id_venta || ''} ${k.folio || ''}`.toLowerCase();
    k._suc = String(k.sucursal || '').toLowerCase();
    return k;
}
window.preprocesarMovimientoKardex = preprocesarMovimientoKardex;

window.filtrarKardex = function() {
    window.kardexLimiteActual = 1000; // Reinicia a 100 al escribir o cambiar fechas
    clearTimeout(timerDebounceKardex);
    timerDebounceKardex = setTimeout(async () => {
        await ejecutarFiltradoKardex();
    }, 180);
};

// Función para sumar más registros sin recalcular filtros
window.cargarMasKardex = function(cantidad) {
    window.kardexLimiteActual += cantidad;
    renderizarFilasKardex(ultimosResultadosKardex);
};

window.kardexModoResumen = true; // true = Resumen Diario rápido | false = Detalle movimiento por movimiento

window.alternarModoKardex = function(activarResumen) {
    window.kardexModoResumen = (typeof activarResumen === 'boolean') ? activarResumen : !window.kardexModoResumen;
    if (typeof window.filtrarKardex === 'function') window.filtrarKardex();
};

// Abre el detalle exacto de 1 producto en 1 fecha (descargando solo ese día de PocketBase)
window.verDetalleKardexDia = async function(fecha, codigo, sucursal) {
    window.kardexModoResumen = false;

    const searchInput = document.getElementById('kardex_buscar');
    const dateIni = document.getElementById('kardex_fecha_ini');
    const dateFin = document.getElementById('kardex_fecha_fin');
    const sucInput = document.getElementById('kardex_sucursal');

    if (searchInput) searchInput.value = codigo;
    if (dateIni) dateIni.value = fecha;
    if (dateFin) dateFin.value = fecha;
    if (sucInput && sucursal) sucInput.value = sucursal;

    // Descargar de PocketBase solo los movimientos de ese día + código para asegurar 100% de detalle
    if (typeof pb !== 'undefined' && navigator.onLine) {
        try {
            const miNegocioId = (pb.authStore?.model?.negocio_id) || localStorage.getItem('pos_negocio_id_saas');
            const filtro = miNegocioId
                ? `negocio_id = "${miNegocioId}" && data.fecha = "${fecha}" && data.codigo = "${codigo}"`
                : `data.fecha = "${fecha}" && data.codigo = "${codigo}"`;

            const resDia = await pb.collection('kardex').getFullList({
                filter: filtro,
                sort: '-created',
                requestKey: null
            });

            if (resDia && resDia.length > 0) {
                kardexIndexado = kardexIndexado || [];
                resDia.forEach(r => {
                    let d = typeof r.data === 'string' ? JSON.parse(r.data) : (r.data || r);
                    let idReal = String(r.doc_id || d.id || r.id);
                    if (!kardexIndexado.some(x => String(x.id) === idReal)) {
                        const nuevoK = preprocesarMovimientoKardex({ ...d, id: idReal, doc_id: idReal, created: r.created });
                        kardexIndexado.push(nuevoK);
                        if (window.dbLocal && dbLocal.kardex) dbLocal.kardex.put(nuevoK).catch(() => {});
                    }
                });
            }
        } catch (e) {
            console.warn("⚠️ No se pudo consultar detalle remoto del día:", e);
        }
    }

    await ejecutarFiltradoKardex();
};

async function ejecutarFiltradoKardex() {
    let searchInput = document.getElementById('kardex_buscar');
    let dateIni = document.getElementById('kardex_fecha_ini');
    let dateFin = document.getElementById('kardex_fecha_fin');
    let sucInput = document.getElementById('kardex_sucursal');
    let tablaCuerpo = document.querySelector('#kardex-tab tbody');

    if (!tablaCuerpo) return;

    let txt = searchInput ? searchInput.value.toLowerCase().trim() : '';
    let fIniVal = dateIni ? dateIni.value : '';
    let fFinVal = dateFin ? dateFin.value : '';

    const norm = (t) => String(t || '').toUpperCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim();
    let sucValorReal = sucInput ? sucInput.value.trim() : '';
    let sucFiltro = norm(sucValorReal);

    let tipoSelect = document.getElementById('kardex_tipo');
    let tipoSeleccionado = tipoSelect ? tipoSelect.value.trim() : "";
    let filtroNorm = norm(tipoSeleccionado);

    // =========================================================================
    // ⚡ RUTA RÁPIDA: MODO RESUMEN DIARIO (kardex_resumenes + día completo en vivo)
    // =========================================================================
    const usarResumen = window.kardexModoResumen && !filtroNorm && typeof window.consultarKardexRapido === 'function';

    if (usarResumen) {
        tablaCuerpo.innerHTML = '<tr><td colspan="10" style="text-align:center; padding:20px; color:#0d6efd;">⚡ Consultando resúmenes diarios...</td></tr>';

        const hoy = (typeof getFechaLocal === 'function') ? getFechaLocal() : new Date().toISOString().split('T')[0];
        let d7 = new Date();
        d7.setDate(d7.getDate() - 7);
        const hace7Dias = `${d7.getFullYear()}-${String(d7.getMonth() + 1).padStart(2, '0')}-${String(d7.getDate()).padStart(2, '0')}`;

        const rIni = fIniVal || hace7Dias;
        const rFin = fFinVal || hoy;
        const sucConsulta = (sucValorReal && !sucFiltro.includes("TODA"))
            ? sucValorReal
            : (typeof sucursalActual !== 'undefined' ? sucursalActual : '');

        let filasResumen = await window.consultarKardexRapido(rIni, rFin, sucConsulta, txt);

        let terms = txt ? txt.split(/\s+/) : [];
        if (terms.length > 0) {
            filasResumen = filasResumen.filter(item => {
                const textoItem = `${item.codigo || ''} ${item.nom || ''}`.toLowerCase();
                return terms.every(t => textoItem.includes(t));
            });
        }

        filasResumen.sort((a, b) => {
            if (b.fecha !== a.fecha) return b.fecha.localeCompare(a.fecha);
            return (b.movs || 0) - (a.movs || 0);
        });

        ultimosResultadosKardex = filasResumen.map(item => ({
            ...item,
            esFilaResumen: true,
            sucursal: sucConsulta || '-'
        }));

        renderizarFilasKardex(ultimosResultadosKardex);
        return;
    }

    // =========================================================================
    // 📋 RUTA DETALLADA: MOVIMIENTO POR MOVIMIENTO
    // =========================================================================
    const coincideTipo = (tipoItem, filtro) => {
        if (!filtro) return true;
        let itemNorm = norm(tipoItem);
        if (itemNorm === filtro) return true;
        if (filtro === 'EDICION' && (itemNorm.includes('EDICION') || itemNorm.includes('MANUAL'))) return true;
        if (filtro === 'AJUSTE' && itemNorm.includes('AJUSTE')) return true;
        if (filtro === 'ANULACION' && (itemNorm.includes('ANULACION') || itemNorm.includes('CANCELACION'))) return true;
        if (filtro.includes('TRANSFERENCIA') && itemNorm.includes(filtro)) return true;
        return itemNorm.includes(filtro);
    };

    const reconstruirIndiceLocal = async () => {
        let mapa = new Map();
        let enMemoria = window.historialKardex || window.kardex || [];
        enMemoria.forEach(k => {
            const proc = window.normalizarRegistroKardex(k, false);
            if (!proc) return;
            mapa.set(window.llaveUnicaKardex(proc), proc);
        });

        if (window.dbLocal && dbLocal.kardex) {
            try {
                let enDisco = await dbLocal.kardex.toArray();
                enDisco.forEach(k => {
                    const proc = window.normalizarRegistroKardex(k, false);
                    if (!proc) return;
                    const key = window.llaveUnicaKardex(proc);
                    if (!mapa.has(key)) mapa.set(key, proc);
                });
            } catch (_) {}
        }
        return Array.from(mapa.values());
    };

    if (!kardexIndexado) {
        kardexIndexado = await reconstruirIndiceLocal();
    }

    // Consulta completa a PocketBase cuando hay búsqueda por texto/código o por rango de fechas
    if ((txt.length >= 1 || fIniVal || fFinVal) && typeof pb !== 'undefined' && navigator.onLine) {
        const miNegId = window.obtenerNegocioIdActual();
        const prefijoNeg = miNegId ? `negocio_id = "${String(miNegId).replace(/"/g, '\\"')}" && ` : '';

        let filtroFechaPB = '';
        if (fIniVal) filtroFechaPB += ` && created >= "${fIniVal} 00:00:00"`;
        if (fFinVal) {
            let dFin = new Date(`${fFinVal}T00:00:00`);
            dFin.setDate(dFin.getDate() + 2);
            let fFinUTC = dFin.toISOString().split('T')[0];
            filtroFechaPB += ` && created <= "${fFinUTC} 06:00:00"`;
        }

        let filtrosAProbar = [];
        if (txt.length >= 1) {
            let terminoClave = txt.match(/\d+/) ? txt.match(/\d+/)[0] : txt.split(/\s+/)[0];
            let termEsc = String(terminoClave).replace(/"/g, '\\"');
            filtrosAProbar = [
                `${prefijoNeg}(data.codigo = "${termEsc}")${filtroFechaPB}`,
                `${prefijoNeg}(data.codigo ~ "${termEsc}" || data.nombre ~ "${termEsc}")${filtroFechaPB}`,
                `${prefijoNeg}(data ~ "${termEsc}")${filtroFechaPB}`
            ];
            if (!miNegId) filtrosAProbar.push(`data ~ "${termEsc}"`);
        } else {
            let soloFecha = filtroFechaPB.replace(/^ && /, '');
            if (soloFecha) {
                filtrosAProbar = [`${prefijoNeg}${soloFecha}`];
            }
        }

        let itemsNube = [];
        for (let f of filtrosAProbar) {
            try {
                itemsNube = await pb.collection('kardex').getFullList({
                    filter: f,
                    sort: '-created',
                    requestKey: null
                });
                if (itemsNube && itemsNube.length > 0) break;
            } catch (_) {}
        }

        if (itemsNube && itemsNube.length > 0) {
            let nuevosAgregados = 0;
            const llavesExistentes = new Set(kardexIndexado.map(x => window.llaveUnicaKardex(x)));
            const loteGuardar = [];

            itemsNube.forEach(r => {
                let nuevoK = window.normalizarRegistroKardex(r, true);
                if (!nuevoK) return;
                let key = window.llaveUnicaKardex(nuevoK);

                if (!llavesExistentes.has(key)) {
                    llavesExistentes.add(key);
                    kardexIndexado.push(nuevoK);
                    loteGuardar.push(nuevoK);
                    nuevosAgregados++;
                }
            });

            if (loteGuardar.length > 0 && window.dbLocal && dbLocal.kardex) {
                await dbLocal.kardex.bulkPut(loteGuardar).catch(() => {});
            }

            if (nuevosAgregados > 0 && typeof window.recalcularKardexCalculadoLocal === 'function') {
                await window.recalcularKardexCalculadoLocal();
                kardexIndexado = await reconstruirIndiceLocal();
            }
        }
    }

    const parseFechaMs = (fStr, esFin = false) => {
        if (!fStr) return null;
        let str = String(fStr).trim();
        let y, m, d;
        if (str.includes('-')) {
            let p = str.split('-');
            y = parseInt(p[0], 10); m = parseInt(p[1], 10) - 1; d = parseInt(p[2], 10);
        } else if (str.includes('/')) {
            let p = str.split('/');
            d = parseInt(p[0], 10); m = parseInt(p[1], 10) - 1; y = parseInt(p[2], 10);
        } else {
            return null;
        }
        return esFin ? new Date(y, m, d, 23, 59, 59, 999).getTime() : new Date(y, m, d, 0, 0, 0, 0).getTime();
    };

    let tsIni = parseFechaMs(fIniVal, false);
    let tsFin = parseFechaMs(fFinVal, true);
    let terms = txt ? txt.split(/\s+/) : [];

    let filtrados = kardexIndexado.filter(k => {
        if (!k) return false;
        if (sucFiltro && !sucFiltro.includes("TODA") && norm(k.sucursal) !== sucFiltro) return false;
        if (!coincideTipo(k.tipo, filtroNorm)) return false;
        if (tsIni !== null && k._ts < tsIni) return false;
        if (tsFin !== null && k._ts > tsFin) return false;
        if (terms.length > 0 && !terms.every(t => (k._txt || '').includes(t))) return false;
        return true;
    });

    filtrados.sort((a, b) => (b._ts || 0) - (a._ts || 0));

    // Candado final de deduplicación antes de renderizar
    const vistasUnicas = new Set();
    ultimosResultadosKardex = filtrados.filter(k => {
        const key = window.llaveUnicaKardex(k);
        if (vistasUnicas.has(key)) return false;
        vistasUnicas.add(key);
        return true;
    });

    renderizarFilasKardex(ultimosResultadosKardex);

    const filasRenderizadas = tablaCuerpo.querySelectorAll('tr[data-kardex-idx]');
    filasRenderizadas.forEach((tr) => {
        const idx = parseInt(tr.getAttribute('data-kardex-idx'), 10);
        const mov = ultimosResultadosKardex[idx];
        if (!mov || !mov.calculado_local) return;

        const celdaMov = tr.cells && tr.cells[2];
        if (celdaMov && !celdaMov.querySelector('.badge-calculado-local')) {
            celdaMov.insertAdjacentHTML(
                'beforeend',
                `<div class="badge-calculado-local" style="margin-top:4px;">
                    <span style="background:#fff3cd; color:#856404; border:1px solid #ffeeba; padding:1px 6px; border-radius:6px; font-size:10px; font-weight:bold;">
                        🧮 Calculado local
                    </span>
                </div>`
            );
        }
    });
}

function renderizarFilasKardex(resultado) {
    let tablaCuerpo = document.querySelector('#kardex-tab tbody');
    if (!tablaCuerpo) return;

    // Barra superior ligera para cambiar entre Resumen Diario y Detalle
    let html = `
        <tr style="background:#f1f5f9;">
            <td colspan="10" style="padding:8px 12px; display:table-cell;">
                <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px;">
                    <span style="font-size:12px; font-weight:700; color:#334155;">
                        ${window.kardexModoResumen ? '⚡ Vista: Resumen Diario (Rápido)' : '📋 Vista: Detalle de Movimientos'}
                    </span>
                    <button type="button" onclick="window.alternarModoKardex()" style="background:${window.kardexModoResumen ? '#0d6efd' : '#198754'}; color:#fff; border:none; padding:5px 12px; border-radius:6px; font-size:12px; font-weight:bold; cursor:pointer;">
                        ${window.kardexModoResumen ? '📋 Cambiar a Vista Detallada' : '⚡ Volver a Resumen Diario'}
                    </button>
                </div>
            </td>
        </tr>
    `;

    if (resultado.length === 0) {
        tablaCuerpo.innerHTML = html + `<tr><td colspan="10" style="text-align:center; padding: 25px; color:#777;">No se encontraron movimientos para esta búsqueda.</td></tr>`;
        return;
    }

    let filas = resultado.slice(0, window.kardexLimiteActual);

    filas.forEach((r, idx) => {
        if (r.esFilaResumen) {
            const neto = parseFloat(((r.entradas || 0) - (r.ventas || 0) + (r.otros || 0)).toFixed(3));
            const colorNeto = neto < 0 ? '#d32f2f' : '#2e7d32';
            const signoNeto = neto > 0 ? '+' : '';
            const codEsc = String(r.codigo || '').replace(/'/g, "\\'");
            const sucEsc = String(r.sucursal || '').replace(/'/g, "\\'");

            html += `
                <tr style="border-bottom: 1px solid #eaeaea;" onmouseover="this.style.backgroundColor='#f4f8ff'" onmouseout="this.style.backgroundColor='transparent'">
                    <td style="padding: 10px; font-size: 12px; color: #333; vertical-align: middle;">
                        <b>${r.fecha}</b><br>
                        <span style="color:#0d6efd; font-size: 10px; font-weight:bold;">${r.esResumen ? '📦 Consolidado' : '🟢 Hoy (En vivo)'}</span>
                    </td>
                    <td style="padding: 10px; vertical-align: middle; line-height: 1.3;">
                        <span style="font-size: 13px; font-weight: 700; color: #111;">${r.nom || 'Producto'}</span><br>
                        <span style="font-size: 11px; color: #777;">${r.codigo || '-'}</span>
                    </td>
                    <td style="padding: 10px; vertical-align: middle;">
                        <span style="display:inline-block; padding:3px 6px; border-radius:4px; font-size:10px; font-weight:bold; background:#e7f1ff; color:#0d6efd;">
                            RESUMEN (${r.movs || 0} movs)
                        </span><br>
                        <button type="button" onclick="window.verDetalleKardexDia('${r.fecha}', '${codEsc}', '${sucEsc}')" style="margin-top:4px; background:#fff; border:1px solid #0d6efd; color:#0d6efd; border-radius:4px; padding:2px 7px; font-size:10px; font-weight:bold; cursor:pointer;">
                            🔍 Ver detalle
                        </button>
                    </td>
                    <td style="padding: 10px; font-weight: 800; font-size: 13px; text-align:center; vertical-align: middle; color: ${colorNeto};">
                        ${signoNeto}${neto}
                    </td>
                    <td style="padding: 10px; font-size: 13px; text-align:center; color:#777; vertical-align: middle;">
                        ${Number(parseFloat(r.inicial || 0).toFixed(3))}
                    </td>
                    <td style="padding: 10px; font-size: 13px; text-align:center; font-weight: 800; color: #000; vertical-align: middle; background-color: #fafafa;">
                        ${Number(parseFloat(r.final || 0).toFixed(3))}
                    </td>
                    <td style="padding: 10px; font-size: 11px; text-align:right; vertical-align: middle; color:#2e7d32; font-weight:700;">
                        +${Number(parseFloat(r.entradas || 0).toFixed(3))} Ent.
                    </td>
                    <td style="padding: 10px; font-size: 11px; text-align:right; vertical-align: middle; color:#d32f2f; font-weight:700;">
                        -${Number(parseFloat(r.ventas || 0).toFixed(3))} Ven.
                    </td>
                    <td style="padding: 10px; font-size: 12px; vertical-align: middle;">
                        ${r.sucursal || '-'}
                    </td>
                    <td style="padding: 10px; font-size: 11px; vertical-align: middle; color:#666;">
                        Resumen Día
                    </td>
                </tr>
            `;
            return;
        }

        // Fila detallada normal
        let esSalida = (r.cantidad < 0 || String(r.tipo).toUpperCase() === 'VENTA');
        let colorTexto = esSalida ? '#d32f2f' : '#2e7d32';
        let bgBadge = esSalida ? '#ffebee' : '#e8f5e9';
        let signo = r.cantidad > 0 ? '+' : '';
        let precioVal = parseFloat(r.precio || 0).toFixed(2);
        let costoVal = parseFloat(r.costo || 0).toFixed(2);

        let sAntes = (r.stock_antes !== undefined && !isNaN(r.stock_antes)) ? Number(parseFloat(r.stock_antes).toFixed(3)) : '-';
        let sDesp = (r.stock_despues !== undefined && !isNaN(r.stock_despues)) ? Number(parseFloat(r.stock_despues).toFixed(3)) : '-';

        html += `
            <tr data-kardex-idx="${idx}" style="border-bottom: 1px solid #eaeaea;" onmouseover="this.style.backgroundColor='#f4f8ff'" onmouseout="this.style.backgroundColor='transparent'">
                <td style="padding: 10px; font-size: 12px; color: #333; vertical-align: middle;">
                    ${r.fecha} <br> <span style="color:#888; font-size: 11px;">${r.hora || ''}</span>
                </td>
                <td style="padding: 10px; vertical-align: middle; line-height: 1.3;">
                    <span style="font-size: 13px; font-weight: 700; color: #111;">${r.nombre || 'Producto'}</span><br>
                    <span style="font-size: 11px; color: #777;">${r.codigo || '-'}</span>
                </td>
                <td style="padding: 10px; vertical-align: middle;">
                    <span style="display: inline-block; padding: 3px 6px; border-radius: 4px; font-size: 10px; font-weight: bold; background-color: ${bgBadge}; color: ${colorTexto};">
                        ${String(r.tipo || '-').toUpperCase()}
                    </span>
                    <br><span style="font-size: 10px; color:#aaa;">Folio: ${r.id_venta || '-'}</span>
                </td>
                <td style="padding: 10px; font-weight: 800; font-size: 13px; text-align:center; vertical-align: middle; color: ${colorTexto};">
                    ${signo}${r.cantidad || 0}
                </td>
                <td style="padding: 10px; font-size: 13px; text-align:center; color:#777; vertical-align: middle;">
                    ${sAntes}
                </td>
                <td style="padding: 10px; font-size: 13px; text-align:center; font-weight: 800; color: #000; vertical-align: middle; background-color: #fafafa;">
                    ${sDesp}
                </td>
                <td style="padding: 10px; font-size: 12px; text-align:right; vertical-align: middle;">
                    $${precioVal}
                </td>
                <td style="padding: 10px; font-size: 12px; text-align:right; vertical-align: middle; color: #777;">
                    $${costoVal}
                </td>
                <td style="padding: 10px; font-size: 12px; vertical-align: middle;">
                    ${r.sucursal || '-'}
                </td>
                <td style="padding: 10px; font-size: 12px; vertical-align: middle; font-weight: 600;">
                    ${r.cajero || '-'}
                </td>
            </tr>
        `;
    });

    if (resultado.length > filas.length) {
        html += `
            <tr>
                <td colspan="10" style="text-align:center; padding: 16px; background:#f8f9fa; border-top: 1px solid #e2e8f0;">
                    <div style="font-size: 13px; color: #555; margin-bottom: 10px;">
                        Mostrando <b>${filas.length}</b> de <b>${resultado.length}</b> registros encontrados.
                    </div>
                    <div style="display: inline-flex; gap: 10px;">
                        <button type="button" onclick="window.cargarMasKardex(50)" style="background:#007bff; color:#fff; border:none; padding:7px 15px; border-radius:5px; font-weight:bold; font-size:12px; cursor:pointer;">
                            ➕ Ver 50 más
                        </button>
                        <button type="button" onclick="window.cargarMasKardex(100)" style="background:#28a745; color:#fff; border:none; padding:7px 15px; border-radius:5px; font-weight:bold; font-size:12px; cursor:pointer;">
                            ➕ Ver 100 más
                        </button>
                    </div>
                </td>
            </tr>
        `;
    }

    tablaCuerpo.innerHTML = html;
}
// ====================================================================
// === FUNCIONES PRINCIPALES Y UTILIDADES ===
// ====================================================================
function getFechaLocal() {
    let d = new Date(); let year = d.getFullYear(); let month = String(d.getMonth() + 1).padStart(2, '0'); let day = String(d.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
}

function updateClock() {
    let clockEl = document.getElementById('live_clock');
    if(clockEl) {
        let d = new Date();
        // Fecha limpia sin puntos extra (ej. "05 JUN 2026")
        let fecha = d.toLocaleDateString('es-MX', { day: '2-digit', month: 'short', year: 'numeric' }).toUpperCase().replace(/\./g, '');
        // Hora exacta (ej. "10:56:09 PM")
        let hora = d.toLocaleTimeString('es-MX', { hour: '2-digit', minute: '2-digit', second: '2-digit' }).toUpperCase();
        
        // Inyectamos el diseño directo con colores modernos
        clockEl.innerHTML = `
            <div style="font-size: 11px; color: #a0aec0; letter-spacing: 1px; margin-bottom: 3px; white-space: nowrap;">
                <i class="fa-regular fa-calendar-days"></i> ${fecha}
            </div>
            <div style="font-size: 16px; font-weight: bold; color: #00d2ff; letter-spacing: 1px; white-space: nowrap; text-shadow: 0 0 5px rgba(0, 210, 255, 0.4);">
                <i class="fa-regular fa-clock"></i> ${hora}
            </div>
        `;
    }
}

// ====================================================================
// === 🎨 CARGA Y SUBIDA DE FONDOS PERSONALIZADOS ===
// ====================================================================
window.cargarFondosDesdeNube = async function() {
    try {
        // 1. Definir los estándares por defecto (Tus imágenes en GitHub Pages)
        let urlLoginDefault = './img/fondo3.jpg'; 
        let urlPanelDefault = './img/fondo2.jpg';

        // Aplicamos los fondos por defecto de inmediato (Para que nunca se vea blanco)
        let bgLogin = document.getElementById('login-screen');
        if (bgLogin) bgLogin.style.backgroundImage = `linear-gradient(rgba(0,0,0,0.6), rgba(0,0,0,0.6)), url('${urlLoginDefault}')`;

        document.querySelectorAll('.panel-der').forEach(panel => {
            panel.style.backgroundImage = `url('${urlPanelDefault}')`;
            panel.style.backgroundSize = "cover";
            panel.style.backgroundPosition = "center";
            panel.style.backgroundRepeat = "no-repeat"; 
        });

        // 2. Revisamos si el cliente tiene sesión y buscamos sus imágenes privadas
        if (typeof pb !== 'undefined' && pb.authStore.isValid) {
            let miNegocioId = pb.authStore.model.negocio_id;
            let nombreSucursal = String(typeof sucursalActual !== 'undefined' ? sucursalActual : "Matriz").replace(/📍/g, '').trim();

            let filtro = `sucursal='${nombreSucursal}'`;
            if (miNegocioId) filtro += ` && negocio_id='${miNegocioId}'`;

            // 🔥 ANTI-CACHÉ ABSOLUTO: Le ordenamos a la base de datos que traiga la información más reciente
            const records = await pb.collection('config_visual').getFullList({ 
                filter: filtro,
                requestKey: null,
                sort: '-updated' // <-- Esto fuerza a que siempre lea el cambio más nuevo
            });

            if (records.length > 0) {
                const record = records[0];
                let tiempoExacto = new Date().getTime(); // Número único para engañar a la imagen
                
                // 1. Fondo Login personalizado
                if (record.fondo_login) {
                    let urlLoginCustom = pb.files.getUrl(record, record.fondo_login) + '?t=' + tiempoExacto;
                    if(bgLogin) {
                        bgLogin.style.backgroundImage = `linear-gradient(rgba(0,0,0,0.6), rgba(0,0,0,0.6)), url('${urlLoginCustom}')`;
                    }
                }
                
                // 2. Fondo Panel Derecho personalizado
                if (record.fondo_panel) {
                    let urlPanelCustom = pb.files.getUrl(record, record.fondo_panel) + '?t=' + tiempoExacto;
                    document.querySelectorAll('.panel-der').forEach(panel => {
                        panel.style.backgroundImage = `url('${urlPanelCustom}')`;
                    });
                }
            }
        }
    } catch (e) {
        console.warn("⚠️ Error al consultar el diseño visual a la base de datos. Se usaron los estándares.", e);
    }
};

// ⚡ Ejecutar al iniciar la aplicación para que aplique los estándares inmediatamente
setTimeout(() => {
    if (typeof window.cargarFondosDesdeNube === 'function') window.cargarFondosDesdeNube();
}, 800);

window.subirFondos = async function() {
    let fileLogin = document.getElementById('file_fondo_login').files[0];
    let filePanel = document.getElementById('file_fondo_panel').files[0];
    let fileMarca = document.getElementById('file_marca_agua') ? document.getElementById('file_marca_agua').files[0] : null; 
    
    if (!fileLogin && !filePanel && !fileMarca) return alert("⚠️ Selecciona al menos una imagen para subir.");

    let btnTxt = document.getElementById('btn_txt_fondos');
    let txtOriginal = btnTxt.innerText;
    btnTxt.innerText = "⏳ SUBIENDO IMÁGENES A LA NUBE...";
    
    try {
        let nombreSucursal = String(typeof sucursalActual !== 'undefined' ? sucursalActual : "Matriz").replace(/📍/g, '').trim();

        let formData = new FormData();
        if (fileLogin) formData.append('fondo_login', fileLogin);
        if (filePanel) formData.append('fondo_panel', filePanel);
        if (fileMarca) formData.append('marca_agua', fileMarca);
        formData.append('sucursal', nombreSucursal);

        // 🛡️ APLICAMOS EL SELLO DEL NEGOCIO AL FORM DATA
        if (typeof pb !== 'undefined' && pb.authStore.isValid && pb.authStore.model.negocio_id) {
            formData.append('negocio_id', pb.authStore.model.negocio_id);
        }

        // 🌟 BUSCAMOS SI YA EXISTE UN REGISTRO EXCLUSIVO DE ESTA SUCURSAL Y ESTE NEGOCIO
        let miNegocioId = (typeof pb !== 'undefined' && pb.authStore.isValid) ? pb.authStore.model.negocio_id : '';
        let filtro = `sucursal='${nombreSucursal}'`;
        if (miNegocioId) filtro += ` && negocio_id='${miNegocioId}'`;

        const records = await pb.collection('config_visual').getFullList({ 
            filter: filtro,
            requestKey: null 
        });
        
        if (records.length > 0) {
            // Actualiza solo el de esta sucursal
            await pb.collection('config_visual').update(records[0].id, formData, { requestKey: null });
        } else {
            // Crea un registro nuevo para esta sucursal
            await pb.collection('config_visual').create(formData, { requestKey: null });
        }

        alert(`✅ Imágenes actualizadas para la sucursal: ${nombreSucursal}\n\nLos cambios se reflejarán al recargar.`);
        
        document.getElementById('file_fondo_login').value = '';
        document.getElementById('file_fondo_panel').value = '';
        if(document.getElementById('file_marca_agua')) document.getElementById('file_marca_agua').value = '';
        
        if (typeof window.actualizarMarcaDeAgua === 'function') window.actualizarMarcaDeAgua();
        if (typeof window.cargarConfigVisual === 'function') window.cargarConfigVisual(); // Forzamos la descarga de las nuevas imágenes
        
    } catch (error) {
        console.error("Error al subir fondos:", error);
        alert("❌ Ocurrió un error al subir las imágenes.");
    } finally {
        btnTxt.innerText = txtOriginal;
    }
};

function obtenerProductoMaestro(cod) {
    let p = inv[cod];
    if (!p) return null;
    
    // Si tiene un "grupo" (que usaremos como el puente al Maestro) y ese Maestro existe
    if (p.grupo && inv[p.grupo]) {
        return inv[p.grupo]; 
    }
    
    // Si no tiene grupo, él mismo es su propio Maestro
    return p;
}

// ====================================================================
// 🚀 1. ARRANQUE LIGERO (Súper rápido y con memoria protegida)
// ====================================================================
window.onload = async () => { 
    // ====================================================================
// 🛑 GUARDIÁN DE ENTRADA: ¿Está la máquina vinculada a una cuenta?
// ====================================================================
const idNegocio = localStorage.getItem('pos_negocio_id_saas');

if (!idNegocio) {
    console.warn("🛑 Dispositivo sin vinculación. Deteniendo arranque.");

    // 1. Ocultar por completo la interfaz de cobro y barra superior
    document.querySelectorAll('.panel-izq, .panel-der').forEach(el => el.style.display = 'none');
    const header = document.querySelector('header, .navbar, .header, #barra-superior');
    if (header) header.style.display = 'none';

    // 2. Mostrar la ventana de acceso en modo "Vincular Cuenta"
    const pantallaLogin = document.getElementById('login-screen');
    const formVincular = document.getElementById('form_vincular_terminal');
    const formPIN = document.getElementById('form_cajeros_pin');
    const titulo = document.getElementById('login_titulo');

    if (pantallaLogin) pantallaLogin.style.setProperty('display', 'flex', 'important');
    if (formVincular) formVincular.style.display = 'flex';
    if (formPIN) formPIN.style.display = 'none';
    if (titulo) titulo.innerHTML = '🔗 Vincular Computadora';

    // ⛔ FRENO ABSOLUTO: No continúa con nada más
    return;
}

// ====================================================================
    // ⏳ VERIFICACIÓN DE SUSCRIPCIÓN Y LICENCIA (Descarga fecha fresca)
    // ====================================================================
    if (typeof verificarSuscripcion === 'function') {
        const suscripcionActiva = await verificarSuscripcion(true);
        // Si venció el periodo de gracia y la pantalla está bloqueada, detenemos el resto
        if (suscripcionActiva === false) return;
    }

    // 📡 Radar en tiempo real: si cambias la fecha en PocketBase, se actualiza sin recargar
    if (typeof pb !== 'undefined' && pb.authStore.isValid && pb.authStore.model) {
        try {
            pb.collection('users').subscribe(pb.authStore.model.id, async function(e) {
                if (e.action === 'update') {
                    console.log("⚡ Licencia actualizada desde la nube.");
                    pb.authStore.save(pb.authStore.token, e.record);
                    if (typeof verificarSuscripcion === 'function') verificarSuscripcion(false);
                }
            });
        } catch (errSub) {
            console.warn("Aviso radar suscripción:", errSub);
        }
    }


    console.log("🚀 Iniciando sistema... Paso 1: Interfaz y Cajeros");
    
    // 1. Acomodo básico de la pantalla
    document.querySelectorAll('.modal').forEach(m => document.body.appendChild(m));
    setInterval(updateClock, 1000); updateClock(); 
    
    let hoy = typeof getFechaLocal === 'function' ? getFechaLocal() : new Date().toISOString().split('T')[0];
    if(document.getElementById('pr_ini')) document.getElementById('pr_ini').value = hoy; 
    if(document.getElementById('corte_fecha_inicio')) document.getElementById('corte_fecha_inicio').value = hoy; 
    if(document.getElementById('corte_fecha_fin')) document.getElementById('corte_fecha_fin').value = hoy;

    // 2. Conectar la base de datos local
    if (typeof conectarDBLocal === 'function') conectarDBLocal();
    
    // 3. 🛡️ LEER CAJEROS LOCALES PRIMERO (Para nunca perderlos)
    let guardados = localStorage.getItem("pos_usuarios_v9") || localStorage.getItem("pos_usuarios_v1");
    if (guardados) {
        window.usuariosData = JSON.parse(guardados);
    } else {
        // Si está 100% vacío, creamos al Admin por defecto
        window.usuariosData = { "Admin": { pin: "1234", tabs: ["v-tab", "c-tab", "prov-tab", "k-tab", "i-tab", "cli-tab", "pro-tab", "rec-tab", "r-tab", "u-tab", "kardex-tab", "audi-tab"], permisos: ["inv_ciego", "auditoria"] } };
    }

    // 4. Bajar cajeros de la nube y combinarlos sin borrar nada
    if (typeof pb !== 'undefined' && navigator.onLine) {
        let miNegocioId = localStorage.getItem('pos_negocio_id_saas');
        try {
            let res = await pb.collection('usuarios').getFullList({ filter: miNegocioId ? `negocio_id="${miNegocioId}"` : "", requestKey: null });
            res.forEach(u => { window.usuariosData[u.doc_id || u.id] = u.data || u; });
            // Guardamos la combinación final en tu equipo
            try { localStorage.setItem("pos_usuarios_v9", JSON.stringify(window.usuariosData)); } catch(e){}
        } catch(e) { console.warn("Aviso nube cajeros:", e); }
    }

    // 5. Dibujar la lista desplegable obligatoriamente (usando el filtro estricto)
    if (typeof initLoginSelect === 'function') {
        initLoginSelect();
    }

    // 6. Cargar estética y poner el cursor listo
    if (typeof cargarFondosDesdeNube === 'function') cargarFondosDesdeNube();
    if (document.getElementById('login_pin')) document.getElementById('login_pin').focus();
};


// =========================================================================
// 🔀 ENRUTADOR PRINCIPAL (AUTO-RESCATE INFALIBLE)
// =========================================================================
window.changeTab = function(evt, tabName) {
    try {
        // 🚀 0. AUTO-RESCATE NIVEL DIOS: Extrae el Kardex de donde esté y lo pone junto a Ventas
        let tabKardex = document.getElementById('kardex-tab');
        let tabVentas = document.getElementById('v-tab') || document.querySelector('.tabcontent');
        
        if (tabKardex && tabVentas && tabKardex.parentElement !== tabVentas.parentElement) {
            tabVentas.parentElement.appendChild(tabKardex);
            console.log("✅ Kardex liberado del calabozo HTML y reubicado.");
        }

        // 1. Ocultar estrictamente SOLO los contenedores de contenido
        document.querySelectorAll('.tabcontent').forEach(tab => {
            tab.style.display = "none";
        });

        // 2. Remover el estado visual activo solo de los botones de pestaña
        document.querySelectorAll('.t-btn').forEach(btn => {
            btn.classList.remove('active');
        });

        // 3. Encender exclusivamente la pestaña solicitada
        let tabDestino = document.getElementById(tabName);
        if (tabDestino) {
            tabDestino.style.display = "block";
        }
        window.tabActual = tabName;

        // 4. Iluminar el botón presionado
        if (evt && evt.currentTarget) {
            evt.currentTarget.classList.add('active');
        } else {
            let btn = document.getElementById('btn_' + tabName);
            if (btn) btn.classList.add('active');
        }

        // 5. Disparadores de ciclo de vida por módulo (Silenciosos)
        if (tabName === 'kardex-tab' && typeof window.renderKardex === 'function') {
            window.renderKardex();
        }
        if (tabName === 'audi-tab' && typeof cargarBorradoresPendientes === 'function') {
            cargarBorradoresPendientes();
        }
        // 🔒 NUEVO: Disparador de seguridad para la pestaña de Recargas
        if (tabName === 'rec-tab' && typeof window.verificarAccesoRecargas === 'function') {
            window.verificarAccesoRecargas();
        }

        // 6. Autoenfoque inteligente del cursor
        setTimeout(() => {
            let inputObjetivo = null;
            
            if (tabName === 'v-tab' || tabName === 'ventas-tab') inputObjetivo = document.getElementById('v_cod');
            else if (tabName === 'c-tab' || tabName === 'compras-tab') inputObjetivo = document.getElementById('c_cod');
            else if (tabName === 'i-tab' || tabName === 'inv-tab') inputObjetivo = document.getElementById('buscar_inv');
            else if (tabName === 'kardex-tab') inputObjetivo = document.getElementById('kardex_buscar');

            if (inputObjetivo) {
                inputObjetivo.focus({ preventScroll: true });
            }
        }, 100);

    } catch (error) {
        console.error("❌ Error al cambiar de pestaña:", error);
    }
};

// ====================================================================
// 📱 CONTROL DE ACCESO AL PORTAL DE RECARGAS (CENTRADOR Y DISEÑO BLINDADO)
// ====================================================================
// ====================================================================
// 📱 CONTROL DE ACCESO AL PORTAL DE RECARGAS (INYECCIÓN SEGURA)
// ====================================================================

async function verificarAccesoRecargas() {
    let negocioActual = localStorage.getItem('pos_negocio_id_saas');
    let bloqueo = document.getElementById('bloqueo_recargas');
    let portal = document.getElementById('portal_recargas');
    let msgPendiente = document.getElementById('msg_recargas_pendiente');
    let inputs = ['req_nombre', 'req_whatsapp', 'req_correo', 'req_direccion'].map(id => document.getElementById(id));
    let btnSubmit = document.querySelector("button[onclick='enviarSolicitudRecargas()']");

    if (portal) portal.style.display = 'none'; 
    if (bloqueo) bloqueo.style.display = 'block'; 

    if (typeof pb !== 'undefined' && navigator.onLine) {
        try {
            let configRecargas = await pb.collection('config').getFirstListItem(`doc_id="acceso_recargas" && negocio_id="${negocioActual}"`, { requestKey: null });
            
            if (configRecargas && configRecargas.data) {
                if (configRecargas.data.aprobado === true) {
                    if (bloqueo) {
                        bloqueo.style.display = 'none';
                        bloqueo.innerHTML = ''; 
                    }
                    if (portal) {
                        portal.style.display = 'flex';
                        portal.style.position = 'relative'; // Necesario para el menú flotante
                        
                        if (portal.innerHTML.trim() === "") {
                            portal.innerHTML = `
                                <style>
                                    #caja_alerta_recargas {
                                        position: absolute; top: 0; left: 0; width: 100%;
                                        background: rgba(255, 255, 255, 0.95); padding: 10px; text-align: center;
                                        border-bottom: 2px solid #ddd; box-shadow: 0 4px 6px rgba(0,0,0,0.1);
                                        transition: transform 0.4s ease, opacity 0.4s ease;
                                        z-index: 100; transform: translateY(0); opacity: 1;
                                    }
                                    /* Clase que esconde el banner hacia arriba */
                                    #caja_alerta_recargas.oculto {
                                        transform: translateY(-100%); opacity: 0; pointer-events: none;
                                    }
                                    /* Zona invisible de 30px arriba para detectar el mouse */
                                    #zona_magica_top {
                                        position: absolute; top: 0; left: 0; width: 100%; height: 35px; z-index: 99;
                                    }
                                </style>
                                
                                <!-- Detector de mouse -->
                                <div id="zona_magica_top" onmouseenter="document.getElementById('caja_alerta_recargas').classList.remove('oculto')"></div>
                                
                                <!-- Banner flotante -->
                                <div id="caja_alerta_recargas" onmouseleave="document.getElementById('caja_alerta_recargas').classList.add('oculto')">
                                    <span style="color:#666; font-size: 13px; margin-right: 15px;">¿La página se ve en blanco o bloqueada?</span>
                                    <a href="https://www.multiprepaid.mx/web/login/menuprin.aspx" target="_blank" style="background:#2563eb; color:white; padding: 6px 12px; border-radius: 6px; text-decoration:none; font-weight:bold; font-size: 12px; display: inline-block;">🔗 ABRIR PORTAL EN NUEVA PESTAÑA</a>
                                </div>
                                
                                <iframe src="https://www.multiprepaid.mx/web/login/menuprin.aspx" style="width:100%; height:100%; flex-grow:1; border:none; background: #fff; box-sizing: border-box;"></iframe>
                            `;
                            
                            // Auto-ocultar el banner después de 5 segundos
                            setTimeout(() => {
                                let caja = document.getElementById('caja_alerta_recargas');
                                if (caja) caja.classList.add('oculto');
                            }, 5000);
                        }
                    }
                } else {
                    if (msgPendiente) msgPendiente.style.display = 'block';
                    if (btnSubmit) btnSubmit.style.display = 'none';
                    inputs.forEach(input => { if(input) { input.disabled = true; input.style.background = '#f1f5f9'; } });
                }
            }
        } catch(e) {
            console.log("No hay solicitud previa.");
        }
    }
}
window.verificarAccesoRecargas = verificarAccesoRecargas;
async function enviarSolicitudRecargas() {
    let nombre = document.getElementById('req_nombre').value.trim();
    let whatsapp = document.getElementById('req_whatsapp').value.trim();
    let correo = document.getElementById('req_correo').value.trim();
    let direccion = document.getElementById('req_direccion').value.trim();
    let negocioActual = localStorage.getItem('pos_negocio_id_saas');

    if (!nombre || !whatsapp || !correo || !direccion) {
        return alert("⚠️ Por favor completa todos los campos del formulario.");
    }

    if (typeof pb !== 'undefined') {
        try {
            let datosSolicitud = {
                aprobado: false,
                nombre: nombre,
                whatsapp: whatsapp,
                correo: correo,
                direccion: direccion,
                fecha_solicitud: new Date().toISOString()
            };

            await pb.collection('config').create({
                doc_id: 'acceso_recargas',
                negocio_id: negocioActual,
                data: datosSolicitud
            }, { requestKey: null });

            // Recuerda poner aquí tu número real con el 52
            let miNumeroAdmin = "525536355753"; 
            let mensajeFormateado = `🚨 *NUEVA SOLICITUD DE RECARGAS* 🚨\n\n` +
                                    `👤 *Nombre:* ${nombre}\n` +
                                    `💬 *WhatsApp:* ${whatsapp}\n` +
                                    `📧 *Correo:* ${correo}\n` +
                                    `📍 *Dirección:* ${direccion}\n` +
                                    `🏢 *ID Sistema:* ${negocioActual}`;
            
            let linkWhatsapp = `https://api.whatsapp.com/send?phone=${miNumeroAdmin}&text=${encodeURIComponent(mensajeFormateado)}`;
            window.open(linkWhatsapp, '_blank');

            alert("✅ Solicitud enviada exitosamente. Se abrirá WhatsApp para notificar al administrador.");
            window.verificarAccesoRecargas(); 
            
        } catch(e) {
            console.error("Error al enviar solicitud:", e);
            alert("❌ Ocurrió un error de conexión al enviar la solicitud.");
        }
    }
}
// 2do Anclaje obligatorio
window.enviarSolicitudRecargas = enviarSolicitudRecargas;


// ====================================================================
// === MÓDULO DE USUARIOS Y LOGIN ===
// ====================================================================
function initLoginSelect() { 
    let tabMenu = document.querySelector('.tab');
    if (tabMenu) tabMenu.style.display = 'none';

    let sel = document.getElementById('login_user'); 
    if(!sel) return;

    let suc = typeof sucursalActual !== 'undefined' ? sucursalActual : localStorage.getItem('pos_sucursal_actual');
    console.log("🔍 SUCURSAL DE LA TERMINAL:", suc); // Diagnóstico

    if (!suc) {
        sel.innerHTML = '<option value="Admin">Admin</option>';
        return;
    }

    let htmlUsuarios = '<option value="">-- Selecciona Cajero --</option>';
    htmlUsuarios += '<option value="Admin">Admin</option>'; 
    
    if (typeof usuariosData !== 'undefined') {
        Object.keys(usuariosData).forEach(u => {
            if (u === "Admin") return; 
            
            let datosUsuario = usuariosData[u];
            
            // Cubrimos todas las posibilidades de cómo se llame la variable en tu BD
            let permisos = datosUsuario.sucursales_permitidas || datosUsuario.sucursales || datosUsuario.sucursal || [];
            
            let tienePermiso = false;
            
            // Si es una lista (Array)
            if (Array.isArray(permisos)) {
                tienePermiso = permisos.includes(suc);
            } 
            // Si es texto (ej. "San Martin, Centro")
            else if (typeof permisos === 'string') {
                tienePermiso = permisos.includes(suc);
            }

            if (tienePermiso) {
                console.log(`✅ ${u} autorizado para ${suc}`);
                htmlUsuarios += `<option value="${u}">${u}</option>`;
            } else {
                console.log(`❌ ${u} bloqueado`);
            }
        });
    }

    sel.innerHTML = htmlUsuarios;
}
function aplicarPermisosSucursalUI(u, sucF) {
    let tienePermiso = (u === "Admin" || (typeof usuariosData !== 'undefined' && usuariosData[u] && usuariosData[u].permisos && usuariosData[u].permisos.includes('cambiar_sucursal')));
    let selector = document.getElementById('ui_sucursal');

    if (selector) {
        selector.disabled = !tienePermiso;
        for (let i = 0; i < selector.options.length; i++) {
            let opt = selector.options[i];
            let ocultar = !tienePermiso && opt.value !== sucF;
            opt.hidden = ocultar;
            opt.disabled = ocultar;
            opt.style.display = ocultar ? 'none' : '';
        }
        selector.value = sucF;
    }

    if (document.getElementById('corte_sucursal')) document.getElementById('corte_sucursal').disabled = !tienePermiso;
    if (document.getElementById('t_origen')) document.getElementById('t_origen').disabled = !tienePermiso;

    Array.from(document.querySelectorAll('span, b, strong, label')).forEach(el => {
        if (el.children.length === 0 && el.innerText && el.innerText.startsWith('TOTAL VENTA (')) {
            el.innerText = `TOTAL VENTA (${sucF.toUpperCase()})`;
        }
    });
}

window.intentarLogin = async function() {
    let selectUser = document.getElementById('login_user');
    let u = selectUser ? selectUser.value : ""; 
    let tienePermiso = (u === "Admin" || (typeof usuariosData !== 'undefined' && usuariosData[u] && usuariosData[u].permisos && usuariosData[u].permisos.includes('cambiar_sucursal')));

    // Fuente real de la terminal (la misma que usa initLoginSelect)
    let sucTerminal = (typeof sucursalActual !== 'undefined' && sucursalActual) 
        ? sucursalActual 
        : (localStorage.getItem('pos_sucursal_actual') || localStorage.getItem('pos_sucursal_v1'));

    let selectElement = document.getElementById('login_sucursal');
    let sucSelect = (selectElement && selectElement.value && selectElement.value !== "Matriz") ? selectElement.value : null;

    let sucursalAValidar = tienePermiso ? (sucSelect || sucTerminal) : (sucTerminal || sucSelect);

    // Auto-selección solo si nunca se ha configurado ninguna sucursal
    if (!sucursalAValidar || sucursalAValidar === "Matriz" || sucursalAValidar === "null" || sucursalAValidar.trim() === "") {
        let sucursalReal = "";
        let topSel = document.getElementById('ui_sucursal') || selectElement;
        if (topSel && topSel.options.length > 0) {
            for (let i = 0; i < topSel.options.length; i++) {
                let val = topSel.options[i].value;
                if (val && val !== "Matriz" && val !== "null" && val.trim() !== "") {
                    sucursalReal = val;
                    break;
                }
            }
        }
        if (!sucursalReal) {
            let nombreSaaS = (typeof pb !== 'undefined' && pb.authStore?.model?.name) ? pb.authStore.model.name : null;
            sucursalReal = nombreSaaS ? nombreSaaS : "Sucursal Principal";
        }
        sucursalAValidar = sucursalReal;
        alert(`⚠️ Se ha seleccionado automáticamente tu sucursal: "${sucursalAValidar}".\nSi tienes más de una, puedes cambiarla en el menú de la esquina superior derecha.`);
    }

    // Sincronizamos TODAS las variables y memorias a la misma sucursal
    if (typeof sucursalActual !== 'undefined') sucursalActual = sucursalAValidar;
    window.sucursalActual = sucursalAValidar;
    localStorage.setItem('pos_sucursal_v1', sucursalAValidar);
    localStorage.setItem('pos_sucursal_actual', sucursalAValidar);
    if (selectElement) selectElement.value = sucursalAValidar;

    let p = document.getElementById('login_pin').value;
    let datosCajero = (typeof usuariosData !== 'undefined' && usuariosData[u]) ? usuariosData[u] : null;
    let pinValido = datosCajero && datosCajero.pin === p;

    if (pinValido) { 
        // 🔒 Limpieza inmediata de cualquier turno del usuario anterior en RAM
        if (window.sesionCajaActual && window.sesionCajaActual.cajero !== u) {
            window.sesionCajaActual = null;
        }
        let tabMenu = document.querySelector('.tab');
        if (tabMenu) tabMenu.style.display = 'flex';

        usuarioActual = u; 
        window.usuarioActivoGlobal = u;
        let sucF = sucursalAValidar;

        let elCurrentUser = document.getElementById('ui_current_user');
        if (elCurrentUser) elCurrentUser.innerText = u;

        let screen = document.getElementById('login-screen');
        if (screen) {
            screen.style.setProperty('display', 'none', 'important');
            screen.classList.add('oculto');
        }
        
        if (typeof arrancarTablasEInventario === 'function') {
            arrancarTablasEInventario();
        }

        if (!usuariosData[u]) {
            usuariosData[u] = { pin: p, tabs: ["v-tab", "c-tab", "prov-tab", "k-tab", "i-tab", "cli-tab", "pro-tab", "rec-tab", "r-tab", "u-tab", "kardex-tab", "audi-tab"], permisos: ["inv_ciego", "auditoria"] };
            try { localStorage.setItem("pos_usuarios_v1", JSON.stringify(usuariosData)); } catch(e){}
        }

        // Aplicamos permisos y visibilidad de sucursales sin destruir el HTML
        aplicarPermisosSucursalUI(u, sucF);
        
        document.querySelectorAll('.t-btn').forEach(btn => btn.style.display = 'none');
        let allowedTabs = usuariosData[u].tabs || ["v-tab", "c-tab", "prov-tab", "k-tab", "i-tab", "cli-tab", "pro-tab", "rec-tab", "r-tab", "u-tab", "kardex-tab", "audi-tab"];
        
        allowedTabs.forEach(tabId => { 
            let btn = document.getElementById('btn_' + tabId); 
            if (btn) btn.style.display = 'block'; 
        });
        
        if (allowedTabs.length > 0) {
            let primerBoton = document.getElementById('btn_' + allowedTabs[0]);
            if (primerBoton) primerBoton.click();
        }
        
        if (typeof renderI === 'function') renderI();
        if (typeof renderCorte === 'function') renderCorte(); 
        
        let loginPinInput = document.getElementById('login_pin');
        if (loginPinInput) loginPinInput.value = '';

        // Reaplicamos una vez por si arrancarTablasEInventario() llena opciones de forma asíncrona
        setTimeout(() => aplicarPermisosSucursalUI(u, sucF), 350);
        
        if (typeof window.verificarSuscripcion === 'function') window.verificarSuscripcion();

        setTimeout(async () => {
            // Limpiamos primero para nunca heredar la caja del usuario anterior
            window.sesionCajaActual = null;

            if (typeof window.cargarSesionCajaActiva === 'function') {
                await window.cargarSesionCajaActiva();
            }

            const tieneCajaPropia = window.sesionCajaActual &&
                window.sesionCajaActual.estado === 'abierta' &&
                window.sesionCajaActual.cajero === u;

            if (!tieneCajaPropia) {
                window.sesionCajaActual = null;
                if (typeof actualizarIndicadorTurnoUI === 'function') actualizarIndicadorTurnoUI();

                let deseaAbrir = confirm(`🏪 No tienes ningún turno abierto, ${u}.\n\n¿Deseas INICIAR TURNO e ingresar el Fondo Inicial ahora?`);
                if (deseaAbrir && typeof abrirMontoInicialCaja === 'function') {
                    abrirMontoInicialCaja();
                }
            }
        }, 400);

    } else { 
        alert("PIN Incorrecto"); 
    }
};
window.actualizarMarcaDeAgua = async function() {
    let nombreSucursal = String(typeof sucursalActual !== 'undefined' ? sucursalActual : "Matriz").replace(/📍/g, '').trim();
    
    let contenedorPanel = document.querySelector('.panel-izq');
    if (!contenedorPanel) return; 

    // 1. RUTA POR DEFECTO
    let urlLogoFinal = './img/marca_agua.jpg';

    // 2. CONSULTAR SI EXISTE PERSONALIZADA EN POCKETBASE
    try {
        let urlPB = `https://onyx-badger.pikapod.net/api/collections/config_visual/records?filter=(sucursal='${nombreSucursal}')`;
        let respuesta = await fetch(urlPB);
        let data = await respuesta.json();

        if (data.items && data.items.length > 0 && data.items[0].marca_agua) {
            let configVisual = data.items[0];
            let tiempoExacto = new Date().getTime();
            urlLogoFinal = `https://onyx-badger.pikapod.net/api/files/${configVisual.collectionId}/${configVisual.id}/${configVisual.marca_agua}?t=${tiempoExacto}`;
        }
    } catch (error) {
        console.warn("⚠️ Error al consultar marca de agua en nube, usando default:", error);
    }

    // 3. APLICACIÓN DUAL (Para cubrir cómo lo tenga estructurado tu CSS)
    // Opción A: Si tu CSS usa var(--logo-sucursal)
    contenedorPanel.style.setProperty('--logo-sucursal', `url('${urlLogoFinal}')`);

    // Opción B: Aplicación directa al estilo de fondo del contenedor
    contenedorPanel.style.backgroundImage = `url('${urlLogoFinal}')`;
    contenedorPanel.style.backgroundRepeat = "no-repeat";
    contenedorPanel.style.backgroundPosition = "center";
    contenedorPanel.style.backgroundSize = "contain"; // o "cover" según cómo la prefieras
};
window.filtrarUsuariosPorSucursal = function() {
    let selectorUsuarios = document.getElementById('login_user');
    if(!selectorUsuarios) return;

    // 1. Buscamos la sucursal guardada (lee la variable global o la memoria local)
    let sucursalElegida = (typeof sucursalActual !== 'undefined' && sucursalActual) 
                          ? sucursalActual 
                          : localStorage.getItem('pos_sucursal_actual');
    
    // 2. Si la terminal no tiene sucursal, SE BLOQUEA TODO y solo queda Admin
    if (!sucursalElegida || sucursalElegida === "") {
        selectorUsuarios.innerHTML = '<option value="Admin">Admin</option>';
        return;
    }
    
    // 3. Si hay sucursal, empezamos la lista solo con Admin
    let htmlUsuarios = '<option value="">-- Selecciona Cajero --</option>';
    htmlUsuarios += '<option value="Admin">Admin</option>'; 
    
    // 4. Filtro ESTRICTO: Solo agrega a los que coincidan con la sucursal
    if (typeof usuariosData !== 'undefined') {
        Object.keys(usuariosData).forEach(u => {
            if (u === "Admin") return; // Admin ya está arriba
            
            let datosUsuario = usuariosData[u];
            
            // Busca en "sucursales_permitidas", si no existe busca en "sucursales", si no, asume vacío
            let arregloSucursales = datosUsuario.sucursales_permitidas || datosUsuario.sucursales || [];
            
            // Solo si el nombre de la sucursal está dentro de su configuración, se muestra
            if (arregloSucursales.includes(sucursalElegida)) {
                htmlUsuarios += `<option value="${u}">${u}</option>`;
            }
        });
    }

    selectorUsuarios.innerHTML = htmlUsuarios;
};
function cerrarSesion() {
    usuarioActual = "";
    window.usuarioActivoGlobal = "";
    window.sesionCajaActual = null;
    window.sesionCorteEnCurso = null;
    try {
        localStorage.removeItem("pos_sesion_activa");
        localStorage.removeItem("pos_sesion_caja");
    } catch (e) {}

    if (typeof window.actualizarIndicadorTurnoUI === "function") {
        window.actualizarIndicadorTurnoUI();
    }

    const modalCobro = document.getElementById('modalCobro');
    if (modalCobro) modalCobro.style.display = 'none';

    const screen = document.getElementById('login-screen');
    if (screen) {
        screen.classList.remove('oculto');
        screen.style.display = 'flex';
    }
    const pin = document.getElementById('login_pin');
    if (pin) {
        pin.value = '';
        pin.focus();
    }
}
function renderUsuarios() {
    if (typeof usuariosData === 'undefined' || !usuariosData) return;
    
    let html = ''; 
    Object.keys(usuariosData).forEach(u => {
        let p = usuariosData[u] || {};
        
        // 🛡️ Blindaje: Si tabs no existe o no es un arreglo, usa un arreglo vacío
        let tabsSeguras = Array.isArray(p.tabs) ? p.tabs : [];
        let badges = tabsSeguras.map(t => `<span class="badge-kit">${String(t).replace('-tab','').toUpperCase()}</span>`).join(' ');
        
        let btnEditar = `<button style="background:var(--p); color:white; border:none; padding:5px 10px; border-radius:5px; margin-right:5px; cursor:pointer;" onclick="editarUsuario('${u}')">✏️</button>`;
        let btnEliminar = u !== 'Admin' ? `<button style="background:var(--danger); color:white; border:none; padding:5px 10px; border-radius:5px; cursor:pointer;" onclick="eliminarUsuario('${u}')">✕</button>` : '';
        
        html += `<tr><td><b>${u}</b></td><td>${badges || '<small style="color:#94a3b8;">Sin pestañas</small>'}</td><td>${btnEditar}${btnEliminar}</td></tr>`;
    });
    
    let lista = document.getElementById('u_lista');
    if (lista) lista.innerHTML = html;
}
window.guardarUsuario = async function() {
    let nom = document.getElementById('u_nombre').value.trim(); 
    let pin = document.getElementById('u_pin').value.trim();
    if(!nom || !pin) return alert("Llena nombre y PIN");
    
    let tabs = []; 
    // 👉 CORRECCIÓN 1: Se agregó 'audi-tab' a la lista de lectura
    ['v-tab', 'c-tab', 'prov-tab', 'k-tab', 'i-tab', 'cli-tab', 'pro-tab', 'rec-tab', 'r-tab', 'u-tab', 'kardex-tab', 'audi-tab'].forEach(t => {
        let chk = document.getElementById('chk_' + t);
        if(chk && chk.checked) tabs.push(t); 
    });
    
    if(tabs.length === 0) return alert("Debes seleccionar al menos un módulo permitido.");
    
    let sucursalesSeleccionadas = Array.from(document.querySelectorAll('.cb-sucursal:checked')).map(cb => cb.value).join(',');
    
    let permisos = [];
    if (document.getElementById('perm_inv_ciego') && document.getElementById('perm_inv_ciego').checked) permisos.push('inv_ciego');
    
    // Si se marca la casilla "Auditorías (Admin)", se otorga el permiso y se inyecta el acceso a la pestaña
    if (document.getElementById('perm_auditoria') && document.getElementById('perm_auditoria').checked) {
        permisos.push('auditoria');
        if (!tabs.includes('audi-tab')) {
            tabs.push('audi-tab');
        }
    }

    // 👉 NUEVO: Lee la nueva casilla de Cambiar Sucursal
    if (document.getElementById('perm_cambio_sucursal') && document.getElementById('perm_cambio_sucursal').checked) {
        permisos.push('cambiar_sucursal');
    }

    // 👉 NUEVO: Lee la casilla de Ajustar Stock sin PIN
    if (document.getElementById('perm_ajuste_sin_pin') && document.getElementById('perm_ajuste_sin_pin').checked) {
        permisos.push('ajuste_sin_pin');
    }

    let objetoUsuario = { 
        pin: pin, 
        tabs: tabs, 
        sucursales_permitidas: sucursalesSeleccionadas,
        permisos: permisos 
    };
    
    // 1. Guardado Local
    window.usuariosData = window.usuariosData || {};
    window.usuariosData[nom] = objetoUsuario;
    try { localStorage.setItem("pos_usuarios_v1", JSON.stringify(window.usuariosData)); } catch(e){}
    try { localStorage.setItem("pos_usuarios_v9", JSON.stringify(window.usuariosData)); } catch(e){}

    // 2. Subida a la Nube (SaaS)
    if (typeof pb !== 'undefined' && pb.authStore && pb.authStore.isValid) {
        let miNegocioId = pb.authStore.model.negocio_id;
        try {
            let userNube = {
                doc_id: nom,
                negocio_id: miNegocioId,
                data: objetoUsuario
            };
            
            // Revisa si existe para actualizar o crear
            try {
                let existe = await pb.collection('usuarios').getFirstListItem(`doc_id="${nom}" && negocio_id="${miNegocioId}"`, { requestKey: null });
                await pb.collection('usuarios').update(existe.id, userNube, { requestKey: null });
            } catch(e) {
                await pb.collection('usuarios').create(userNube, { requestKey: null });
            }
            console.log("✅ Cajero guardado en PocketBase.");
        } catch(errPB) {
            console.error("⚠️ Error guardando cajero en nube:", errPB);
        }
    }
    
    // 3. Limpieza de Pantalla
    alert("✅ Cajero guardado correctamente."); 
    document.getElementById('u_nombre').value = ''; 
    document.getElementById('u_pin').value = ''; 
    document.getElementById('u_nombre').readOnly = false;
    document.getElementById('u_nombre').style.background = '#fff';
    
    // 👉 CORRECCIÓN 2: Se agregó 'audi-tab' a la lista de limpieza para que se desmarque la casilla
    ['v-tab', 'c-tab', 'prov-tab', 'k-tab', 'i-tab', 'cli-tab', 'pro-tab', 'rec-tab', 'r-tab', 'u-tab', 'kardex-tab', 'audi-tab'].forEach(t => {
        let chk = document.getElementById('chk_' + t);
        if(chk) chk.checked = false;
    });
    
    if (document.getElementById('perm_inv_ciego')) document.getElementById('perm_inv_ciego').checked = false;
    if (document.getElementById('perm_auditoria')) document.getElementById('perm_auditoria').checked = false;
    
    // 👉 NUEVO: Limpia la nueva casilla al terminar de guardar
    if (document.getElementById('perm_cambio_sucursal')) document.getElementById('perm_cambio_sucursal').checked = false;

    document.querySelectorAll('.cb-sucursal').forEach(cb => cb.checked = false);
    
    // 4. Actualizar Tablas y Menú de Login (ESTA ES LA CLAVE)
    if(typeof renderUsuarios === 'function') renderUsuarios();
    
    // 🔄 Redibuja el menú del login
    let selectLogin = document.getElementById('login_user');
    if (selectLogin) {
        selectLogin.innerHTML = "";
        Object.keys(window.usuariosData).forEach(u => {
            selectLogin.innerHTML += `<option value="${u}">${u}</option>`;
        });
    }
};
function editarUsuario(nom) {
    let u = usuariosData[nom];
    if(!u) return;
    document.getElementById('u_nombre').value = nom;
    document.getElementById('u_pin').value = u.pin;
    document.getElementById('u_nombre').readOnly = true;
    document.getElementById('u_nombre').style.background = '#eee';

    // Limpiamos pestañas y marcamos las permitidas
    ['v-tab', 'c-tab', 'prov-tab', 'k-tab', 'i-tab', 'cli-tab', 'pro-tab', 'rec-tab', 'r-tab', 'u-tab', 'kardex-tab'].forEach(t => {
        let chk = document.getElementById('chk_' + t); 
        if(chk) chk.checked = false; 
    });
    u.tabs.forEach(t => {
        let chk = document.getElementById('chk_' + t);
        if(chk) chk.checked = true;
    });

    // 🏢 NUEVO: Limpiamos sucursales y marcamos las permitidas
    document.querySelectorAll('.cb-sucursal').forEach(cb => cb.checked = false);
    if (u.sucursales_permitidas) {
        let permitidas = u.sucursales_permitidas.split(',');
        document.querySelectorAll('.cb-sucursal').forEach(cb => {
            if (permitidas.includes(cb.value)) cb.checked = true;
        });
    } else {
        // Por defecto, si no tiene nada (ej. Admin antiguo), le marcamos todas para no bloquearlo
        document.querySelectorAll('.cb-sucursal').forEach(cb => cb.checked = true);
    }
    // 🔐 Cargar permisos especiales (inv_ciego, auditoria, cambiar_sucursal, ajuste_sin_pin)
    const permisosUsuario = Array.isArray(u.permisos) ? u.permisos : [];
    document.querySelectorAll('.perm_check').forEach(chk => {
        chk.checked = permisosUsuario.includes(chk.value);
    });

    document.getElementById('u_nombre').focus();
    window.scrollTo({ top: 0, behavior: 'smooth' });
}



window.eliminarUsuario = async function(nom) {
    if (!nom || nom === 'Admin') return alert("No puedes eliminar al administrador.");
    if (!confirm("¿Seguro de eliminar a " + nom + "?")) return;

    // 1. Eliminar de la memoria activa
    if (window.usuariosData) delete window.usuariosData[nom];
    if (typeof usuariosData !== 'undefined') delete usuariosData[nom];

    // 2. Actualizar localStorage para que no regrese al recargar
    try { localStorage.setItem("pos_usuarios_v1", JSON.stringify(window.usuariosData)); } catch(e) {}
    try { localStorage.setItem("pos_usuarios_v9", JSON.stringify(window.usuariosData)); } catch(e) {}

    // 3. Eliminar de PocketBase (la nube)
    if (typeof pb !== 'undefined' && pb.authStore && pb.authStore.isValid) {
        let miNegocioId = pb.authStore.model.negocio_id;
        try {
            let existe = await pb.collection('usuarios').getFirstListItem(`doc_id="${nom}" && negocio_id="${miNegocioId}"`, { requestKey: null });
            await pb.collection('usuarios').delete(existe.id, { requestKey: null });
            console.log("🗑️ Cajero eliminado de PocketBase:", nom);
        } catch(errPB) {
            console.warn("⚠️ No se encontró en PocketBase o ya estaba eliminado:", errPB);
        }
    }

    // 4. Refrescar tabla de configuración y selector de Login
    if (typeof renderUsuarios === 'function') renderUsuarios();
    if (typeof initLoginSelect === 'function') initLoginSelect();

    alert("✅ Usuario eliminado correctamente.");
};

// ====================================================================
// === SUCURSALES Y CONFIGURACIÓN ===
// ====================================================================
function cambiarSucursal(ns) { 
    // 1. Verificamos si es Admin o si tiene el permiso asignado
    let tienePermiso = false;
    if (usuarioActual === "Admin") {
        tienePermiso = true;
    } else if (usuarioActual !== "" && usuariosData[usuarioActual] && usuariosData[usuarioActual].permisos && usuariosData[usuarioActual].permisos.includes('cambiar_sucursal')) {
        tienePermiso = true;
    }

    // 2. Si no tiene el permiso, bloqueamos el cambio
    if (!tienePermiso) {
        alert("❌ Acceso Denegado. No tienes permiso para cambiar la sucursal de trabajo.");
        document.getElementById('ui_sucursal').value = sucursalActual; 
        return; 
    }

    // 🌟 LIMPIEZA: Nos aseguramos de guardar el nombre puro sin el emoji del pin (📍)
    sucursalActual = String(ns || "").replace(/📍/g, '').trim(); 
    
    localStorage.setItem("pos_sucursal", sucursalActual); 
    actualizarEtiquetasSucursal(); 
    
    if (document.getElementById('corte_sucursal')) document.getElementById('corte_sucursal').value = sucursalActual;
    if (document.getElementById('cfg_sucursal')) document.getElementById('cfg_sucursal').value = sucursalActual;
    
    // 🛡️ ESCUDO: Vaciamos todos los carritos al cambiar de sucursal
    carV = []; 
    carC = []; 
    carK = []; 
    carT = []; 
    carR = [];
    
    cargarConfigEnUI(); 
    renderI(); 
    renderCorte(); 
    renderV(); 
    renderC(); // Limpiamos visualmente la pantalla de compras
    
    actualizarContadorRecepciones(); 
    actualizarContadorPausadas(); 
    renderClientes(); 
    renderPromos();

    // 🌟 AHORA SÍ: Dentro de la función para que se ejecute en cada cambio
    if (typeof renderProveedores === 'function') {
        renderProveedores();
    }
}

window.actualizarEtiquetasSucursal = function() { 
    let suc = (typeof sucursalActual !== 'undefined' && sucursalActual) ? sucursalActual : "Matriz";

    // 1. Mantiene tus colores y etiquetas originales
    document.querySelectorAll('.lbl-suc-act').forEach(el => {
        if(el) el.innerText = suc.toUpperCase();
    }); 
    
    let root = document.documentElement;
    if (suc === "Matriz" || suc === "Principal") { root.style.setProperty('--p', '#007bff'); } 
    else if (suc === "Sucursal 1") { root.style.setProperty('--p', '#6f42c1');} 
    else if (suc === "Sucursal 2") { root.style.setProperty('--p', '#20c997'); }

    // 2. LA SOLUCIÓN: Busca el carrito sin importar qué sucursal estaba antes
    let tituloCarrito = document.querySelector('.v-total-title');
    if (tituloCarrito) {
        tituloCarrito.innerText = `TOTAL VENTA (${suc.toUpperCase()})`;
    } else {
        Array.from(document.querySelectorAll('span, b, strong, label')).forEach(el => {
            // 👉 Al usar startsWith, atrapa el título sin importar si dice MATRIZ, PEQUEÑA, etc.
            if (el.children.length === 0 && el.innerText && el.innerText.startsWith('TOTAL VENTA (')) {
                el.innerText = `TOTAL VENTA (${suc.toUpperCase()})`;
            }
        });
    }
};

function actualizarSelectsSucursales() {
    if (!listaSucursales || listaSucursales.length === 0) listaSucursales = ["Matriz"]; 
    let optionsNormal = listaSucursales.map(s => `<option value="${s}">📍 ${s}</option>`).join('');
    let optionsGlobal = '<option value="">Todas (Global)</option>' + optionsNormal;
    let optionsPromo = '<option value="Todas">Todas (Global)</option>' + optionsNormal;
    
    if(document.getElementById('ui_sucursal')) document.getElementById('ui_sucursal').innerHTML = optionsNormal;
    if(document.getElementById('cfg_sucursal')) document.getElementById('cfg_sucursal').innerHTML = optionsNormal;
    if(document.getElementById('t_origen')) document.getElementById('t_origen').innerHTML = optionsNormal;
    if(document.getElementById('t_destino')) document.getElementById('t_destino').innerHTML = optionsNormal;
    if(document.getElementById('corte_sucursal')) document.getElementById('corte_sucursal').innerHTML = optionsGlobal;
    if(document.getElementById('pr_sucursal')) document.getElementById('pr_sucursal').innerHTML = optionsPromo;
    
    // 🏢 DIBUJO DE LAS CASILLAS EN LA PESTAÑA DE AJUSTES (DISEÑO TIPO TARJETA)
    let cajaSucursales = document.getElementById('contenedor_checkbox_sucursales');
    if (cajaSucursales) {
        let htmlCheckboxes = listaSucursales.map(s => {
            let idLimpio = s.replace(/\s+/g, '_');
            return `<div style="display: flex !important; flex-direction: row !important; align-items: center !important; justify-content: center !important; background: #ffffff !important; border: 2px solid var(--p, #0d6efd) !important; padding: 10px 15px !important; border-radius: 8px !important; cursor: pointer !important; box-shadow: 0 2px 4px rgba(0,0,0,0.1) !important;" onclick="let cb = this.querySelector('input'); cb.checked = !cb.checked;">
                <input type="checkbox" class="cb-sucursal" value="${s}" id="chk_${idLimpio}" checked style="margin: 0 10px 0 0 !important; width: 20px !important; height: 20px !important; pointer-events: none !important;">
                <span style="font-size: 15px !important; font-weight: bold !important; color: var(--p, #0d6efd) !important; margin: 0 !important; white-space: nowrap !important;">📍 ${s}</span>
            </div>`;
        }).join('');
        cajaSucursales.innerHTML = htmlCheckboxes;
    }
    
    if(document.getElementById('ui_sucursal') && typeof sucursalActual !== 'undefined' && listaSucursales.includes(sucursalActual)) {
        document.getElementById('ui_sucursal').value = sucursalActual;
    }
}
   

function renderGestSucursales() {
    let html = listaSucursales.map((s, i) => `
        <tr>
            <td><b>${s}</b></td>
            <td>
                <button style="background:var(--p); color:white; border:none; padding:5px 10px; border-radius:5px; cursor:pointer;" title="Renombrar" onclick="renombrarSucursal(${i})">✏️</button>
                ${s !== 'Matriz' ? `<button style="background:var(--danger); color:white; border:none; padding:5px 10px; border-radius:5px; cursor:pointer; margin-left:5px;" title="Eliminar" onclick="eliminarSucursal(${i})">✕</button>` : ''}
            </td>
        </tr>
    `).join('');
    if(document.getElementById('lista_gest_suc')) document.getElementById('lista_gest_suc').innerHTML = html;
    actualizarSelectsSucursales();
}

function agregarSucursal() {
    let nombre = prompt("📝 Ingresa el nombre de la nueva sucursal:");
    if (!nombre) return; 
    nombre = nombre.trim();
    if (nombre === "") return alert("❌ El nombre no puede estar vacío.");
    if (listaSucursales.includes(nombre)) return alert("⚠️ Esa sucursal ya existe.");
    
    listaSucursales.push(nombre);
    db.collection("config").doc("sucursales").set({ lista: listaSucursales }).catch(e => console.log(e));
}

function renombrarSucursal(index) {
    let oldName = listaSucursales[index];
    let newName = prompt(`Ingresa el nuevo nombre para "${oldName}":`, oldName);
    if(!newName || newName.trim() === "" || newName === oldName) return;
    if(listaSucursales.some(s => s.toLowerCase() === newName.trim().toLowerCase())) return alert("❌ Ya existe.");
    
    listaSucursales[index] = newName.trim();
    db.collection("config").doc("sucursales").set({ lista: listaSucursales }).catch(e => console.log(e));
    if(sucursalActual === oldName) cambiarSucursal(newName.trim());
}

function eliminarSucursal(index) {
    let nom = listaSucursales[index];
    if(nom === 'Matriz') return alert("❌ La Matriz no se puede eliminar.");
    if(confirm(`⚠️ ¿Eliminar la sucursal "${nom}"?`)) {
        listaSucursales.splice(index, 1);
        db.collection("config").doc("sucursales").set({ lista: listaSucursales }).catch(e => console.log(e));
        if(sucursalActual === nom) cambiarSucursal('Matriz');
    }
}

function cargarConfigEnUI() {
    let sucAEditar = document.getElementById('cfg_sucursal') ? document.getElementById('cfg_sucursal').value : sucursalActual;
    let cfg = configTienda[sucAEditar] || { nombre: "Mi Tienda", detalles: "", mensaje: "", fontSize: 14 };
    
    if (document.getElementById('cfg_nombre')) document.getElementById('cfg_nombre').value = cfg.nombre || "Mi Tienda"; 
    if (document.getElementById('cfg_detalles')) document.getElementById('cfg_detalles').value = cfg.detalles || ""; 
    if (document.getElementById('cfg_mensaje')) document.getElementById('cfg_mensaje').value = cfg.mensaje || "";
    if (document.getElementById('cfg_font')) document.getElementById('cfg_font').value = cfg.fontSize || 14;

    let cfgActual = configTienda[sucursalActual] || { nombre: "Mi Tienda", detalles: "", mensaje: "¡Gracias por su compra!", fontSize: 14 };
    if(document.getElementById('ticket_print_nombre')) document.getElementById('ticket_print_nombre').innerText = cfgActual.nombre || "Mi Tienda";
    if(document.getElementById('ticket_print_detalles')) document.getElementById('ticket_print_detalles').innerText = cfgActual.detalles || "";
    if(document.getElementById('ticket_print_mensaje')) document.getElementById('ticket_print_mensaje').innerText = cfgActual.mensaje || "¡Gracias por su compra!";
    if(document.getElementById('visor_print_nombre')) document.getElementById('visor_print_nombre').innerText = cfgActual.nombre || "Mi Tienda";

    document.documentElement.style.setProperty('--ticket-font', (cfgActual.fontSize || 14) + 'px');
}

function guardarConfigTicket() {
    let sucAEditar = document.getElementById('cfg_sucursal').value;
    if(!configTienda[sucAEditar]) configTienda[sucAEditar] = {};
    configTienda[sucAEditar].nombre = document.getElementById('cfg_nombre').value.trim() || "Mi Tienda";
    configTienda[sucAEditar].detalles = document.getElementById('cfg_detalles').value.trim();
    configTienda[sucAEditar].mensaje = document.getElementById('cfg_mensaje').value.trim();
    configTienda[sucAEditar].fontSize = parseInt(document.getElementById('cfg_font').value) || 14;
    
    localStorage.setItem("pos_config_v11", JSON.stringify(configTienda));
    db.collection("config").doc("ticket").set(configTienda)
    .then(() => { alert(`✅ Formato guardado para ${sucAEditar}`); cargarConfigEnUI(); })
    .catch(err => alert("⚠️ Guardado localmente, error en nube."));
}

// ====================================================================
// === MÓDULO DE INVENTARIO (I-TAB) ===
// ====================================================================
function renderI() { 
    try {
        let container = document.getElementById('admin_total_inv_container');
        if (usuarioActual === "Admin") {
            if (container) container.style.display = 'inline-block'; 
            let totalValuacion = 0;
            Object.keys(inv).forEach(k => {
                let p = inv[k];
                if (p && p.tipo !== 'kit') {
                    let stockActual = (p.stock && p.stock[sucursalActual]) || 0;
                    let costoBase = parseFloat(p.cos) || 0;
                    totalValuacion += (stockActual * costoBase);
                }
            });
            let lbl = document.getElementById('lbl_total_inv_cost');
            if (lbl) lbl.innerText = totalValuacion.toLocaleString('es-MX', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
        } else {
            if (container) container.style.display = 'none';
        }

        let deps = new Set();
        Object.values(inv).forEach(item => { if(item && item.dep) deps.add(item.dep); });
        let depSelect = document.getElementById('filtro_dep');
        if (depSelect) {
            let currentVal = depSelect.value;
            depSelect.innerHTML = '<option value="">📁 Todos los Deptos</option>' + 
                Array.from(deps).sort().map(d => `<option value="${d}">${d}</option>`).join('');
            depSelect.value = currentVal;
        }

        filtrarInventario(true); 
    } catch(err) { console.error("Error en renderI:", err); }
}
// 🔄 CEREBRO DE ORDENAMIENTO DE TABLA
window.ordenInvCol = 'ganancia'; // Inicia ordenando por ganancia
window.ordenInvAsc = false;      // Inicia de Mayor a Menor
window.metricasInv = {};         // Memoria rápida para la columna virtual

function cambiarOrdenInv(columna) {
    if (window.ordenInvCol === columna) {
        window.ordenInvAsc = !window.ordenInvAsc; // Invierte el orden si das doble clic
    } else {
        window.ordenInvCol = columna;
        window.ordenInvAsc = false; // Por defecto de Mayor a Menor
    }
    if (typeof filtrarInventario === 'function') filtrarInventario(true);
}
// ====================================================================
// ⚡ INVENTARIO OPTIMIZADO (COMPATIBILIDAD TOTAL Y CERO CONGELAMIENTOS)
// ====================================================================


// ====================================================================
// ⚡ INVENTARIO Y CATÁLOGO (REPARADO Y SIN BLOQUEOS)
// ====================================================================

window.limiteTablaInv = 100;
window.totalCoincidenciasInv = 0;
window._ultimaFirmaFiltroInv = null;

window.cargarMasInventario = function() {
    window.limiteTablaInv = (window.limiteTablaInv || 100) + 50;
    filtrarInventario(true, null, true);
};

function filtrarInventario(mantenerFoco = false, evento = null, inmediato = false) {
    if (evento && (evento.key === 'ArrowDown' || evento.key === 'ArrowUp' || evento.key === 'Enter')) return; 

    clearTimeout(timerFiltroInv);

    const ejecutarFiltro = () => {
        try {
            let elBuscar = document.getElementById('buscar_inv');
            let txt = elBuscar ? elBuscar.value.toLowerCase().trim() : '';
            let terms = txt ? txt.split(/%|\s+/).filter(t => t.trim() !== "") : [];
            
            let elDep = document.getElementById('filtro_dep');
            let depFiltro = elDep ? elDep.value.toLowerCase() : '';

            let elTipo = document.getElementById('filtro_tipo');
            let tipoFiltro = elTipo ? elTipo.value.toLowerCase() : '';

            let elAlerta = document.getElementById('filtro_alerta');
            let alertaFiltro = elAlerta ? elAlerta.value : '';

            // Reinicia a 100 solo si cambia la búsqueda, algún filtro o la sucursal
            let sucClave = typeof sucursalActual !== 'undefined' ? sucursalActual : '';
            let firmaActual = `${sucClave}||${txt}||${depFiltro}||${tipoFiltro}||${alertaFiltro}`;
            if (!inmediato && firmaActual !== window._ultimaFirmaFiltroInv) {
                window.limiteTablaInv = 100;
                window._ultimaFirmaFiltroInv = firmaActual;
            }

            if (!window.metricasVentasCache) window.metricasVentasCache = {};
            window.metricasInv = {}; 
            
            let llaves = Object.keys(inv || {});
            let coincidencias = []; 
            let fnVirtualStock = typeof getVirtualStock === 'function' ? getVirtualStock : null;
            
            for (let i = 0; i < llaves.length; i++) {
                let k = llaves[i]; 
                let x = inv[k];
                if (!x) continue; 
                
                let searchTarget = k.toLowerCase() + " " + (x.nom || '').toLowerCase();
                let matchTxt = terms.length === 0 || terms.every(term => searchTarget.includes(term));
                let matchDep = depFiltro === "" || (x.dep || 'General').toLowerCase() === depFiltro;
                let matchTipo = tipoFiltro === "" || (x.tipo || 'pieza').toLowerCase() === tipoFiltro;
                
                if (!matchTxt || !matchDep || !matchTipo) continue;

                let pMaestro = (x.grupo && inv[x.grupo]) ? inv[x.grupo] : x;
                let codMaestro = (x.grupo && inv[x.grupo]) ? x.grupo : k;
                
                let st = fnVirtualStock ? fnVirtualStock(pMaestro) : (pMaestro.stock || 0);
                
                let cacheDatos = window.metricasVentasCache[codMaestro] || { totalVendidas: 0, promedioDiario: 0 };
                let promDiario = cacheDatos.promedioDiario || 0;
                let ventasAcumuladas = cacheDatos.totalVendidas || 0;
                
                let diasRestantes = 999;
                if (promDiario > 0) {
                    diasRestantes = st / promDiario;
                } else if (st <= 0) {
                    diasRestantes = 0; 
                }

                if (alertaFiltro === 'critico' && !(promDiario > 0 && diasRestantes <= 8)) {
                    continue;
                }
                
                let pv = parseFloat(pMaestro.pv) || 0;
                let pc = parseFloat(pMaestro.pc) || 0; 
                let ganancia = (pv - pc) * ventasAcumuladas;

                window.metricasInv[k] = { 
                    ganancia: ganancia,
                    diasRestantes: diasRestantes,
                    promDiario: promDiario,
                    stockPrecalculado: st
                }; 

                coincidencias.push({
                    id: k,
                    codigo: k,
                    nombre: (x.nom || ''),
                    depto: (x.dep || ''),
                    tipo: (x.tipo || ''),
                    stock: parseFloat(st),
                    precio: pv,
                    ganancia: ganancia
                });
            }
            
            // Ordenamiento por columna activa
            coincidencias.sort((a, b) => {
                let col = window.ordenInvCol || 'ganancia';
                let valA = a[col] !== undefined ? a[col] : 0;
                let valB = b[col] !== undefined ? b[col] : 0;
                
                if (typeof valA === 'string') valA = valA.toLowerCase();
                if (typeof valB === 'string') valB = valB.toLowerCase();
                
                if (valA < valB) return window.ordenInvAsc ? -1 : 1;
                if (valA > valB) return window.ordenInvAsc ? 1 : -1;
                return 0;
            });
            
            window.totalCoincidenciasInv = coincidencias.length;
            let tope = window.limiteTablaInv || 100;
            currentInvKeys = coincidencias.slice(0, tope).map(c => c.id);
            if (!mantenerFoco && !evento) focusInvIndex = currentInvKeys.length > 0 ? 0 : -1;

            // Conservar posición del scroll al agregar +50 filas
            let tbody = document.getElementById('i_lista');
            let contenedorScroll = null;
            let prevScrollTop = 0;
            let prevWinY = window.scrollY;
            if (inmediato && tbody) {
                let el = tbody.parentElement;
                while (el && el !== document.body) {
                    let oy = window.getComputedStyle(el).overflowY;
                    if (oy === 'auto' || oy === 'scroll') {
                        contenedorScroll = el;
                        prevScrollTop = el.scrollTop;
                        break;
                    }
                    el = el.parentElement;
                }
            }
            
            renderTablaInventario();

            if (inmediato) {
                if (contenedorScroll) contenedorScroll.scrollTop = prevScrollTop;
                window.scrollTo(window.scrollX, prevWinY);
            }
            
        } catch(err) { console.error("Error en filtro:", err); }
    };

    if (inmediato) {
        ejecutarFiltro();
    } else {
        timerFiltroInv = setTimeout(ejecutarFiltro, 200);
    }
}

function renderTablaInventario() {
    try {
        let html = '';
        if (!window.metricasInv) window.metricasInv = {};
        let puedeVerAlerta = typeof puedeVerAlertaStock === 'function' ? puedeVerAlertaStock() : false;
        let totalKeys = (currentInvKeys || []).length;

        for (let i = 0; i < totalKeys; i++) {
            let k = currentInvKeys[i]; 
            let x = inv[k];
            if (!x) continue;
            
            let isFocused = (i === focusInvIndex);
            let esEspejo = !!(x.grupo && inv[x.grupo]);
            let pMaestro = esEspejo ? inv[x.grupo] : x;

            let metricas = window.metricasInv[k] || { 
                diasRestantes: 999, 
                ganancia: 0, 
                promDiario: 0, 
                stockPrecalculado: (pMaestro.stock || 0) 
            };

            let st = Number(parseFloat(metricas.stockPrecalculado).toFixed(3));
            let diasRestantes = metricas.diasRestantes;
            let gananciaGenerada = metricas.ganancia;
            let promDiario = metricas.promDiario;

            let mostrarAlerta = puedeVerAlerta && diasRestantes <= 8 && promDiario > 0;
            
            let bgRow = '';
            if (isFocused && mostrarAlerta) bgRow = 'background:#ffe8a1; border-left: 4px solid var(--p);';
            else if (isFocused) bgRow = 'background:#e0f0ff; border-left: 4px solid var(--p);';
            else if (mostrarAlerta) bgRow = 'background:#fff3cd;';

            let precioUnidad = parseFloat(pMaestro.pv) || 0;
            
            let celdaNombre = esEspejo 
                ? `${x.nom} <span class="badge-kit" style="background:#17a2b8; font-size:0.75em; margin-left:5px; padding:2px 6px;">🔗 ESPEJO</span>` 
                : x.nom;
            
            if (mostrarAlerta) {
                celdaNombre += `<br><small style="color:#856404; font-weight:bold;">⚠️ Se agotará en aprox. ${Math.round(diasRestantes)} días</small>`;
            }
            
            let celdaStock = esEspejo ? `<td style="color:#aaa; font-style:italic;"><b>${st}</b> 🔗</td>` : `<td><b>${st}</b></td>`;
            let celdaPrecio = esEspejo ? `<td style="color:#aaa; font-style:italic;">$${precioUnidad.toFixed(2)}</td>` : `<td>$${precioUnidad.toFixed(2)}</td>`;

            html += `<tr style="${bgRow}">
                <td>${isFocused ? '👉 ' : ''}${k}</td>
                <td>${celdaNombre}</td>
                <td><span class="badge-kit" style="background:#6c757d">${x.dep || 'General'}</span></td>
                <td>${(x.tipo || 'pieza').toUpperCase()}</td>
                ${celdaStock}
                ${celdaPrecio}
                <td style="color:#28a745; font-weight:bold;">$${gananciaGenerada.toFixed(2)}</td>
                <td>
                    <button class="no-print" style="background:var(--info); color:white; border:none; padding:5px 10px; border-radius:5px; margin-right:5px; cursor:pointer;" onclick="abrirAjusteStock('${k}')">📦</button>
                    <button class="no-print" style="background:var(--p); color:white; border:none; padding:5px 10px; border-radius:5px; cursor:pointer;" onclick="abrirEditar('${k}')">✏️</button>
                </td>
            </tr>`;
        }

        let totalCoincidencias = window.totalCoincidenciasInv || totalKeys;
        if (totalKeys > 0 && totalCoincidencias > totalKeys) {
            let restantes = totalCoincidencias - totalKeys;
            let siguienteLote = Math.min(50, restantes);
            html += `<tr class="no-print">
                <td colspan="8" style="text-align:center; padding:14px; background:#f8fafc; border-top:1px solid #e2e8f0;">
                    <button type="button" onclick="cargarMasInventario()"
                        style="background:#2563eb; color:#fff; border:none; border-radius:8px; padding:9px 22px; font-size:13px; font-weight:700; cursor:pointer; box-shadow:0 2px 6px rgba(37,99,235,0.25);">
                        ➕ Cargar otros ${siguienteLote} productos (mostrando ${totalKeys.toLocaleString('es-MX')} de ${totalCoincidencias.toLocaleString('es-MX')})
                    </button>
                </td>
            </tr>`;
        }
        
        let tbody = document.getElementById('i_lista');
        if (tbody) {
            tbody.innerHTML = html || '<tr><td colspan="8" style="text-align:center; padding: 20px;">No se encontraron productos</td></tr>';
        }
    } catch(err) { console.error("Error en render:", err); }
}



function getVirtualStock(p) { 
    if(p.tipo === 'kit') {
        let max = Infinity; 
        if(!p.comp || p.comp.length===0) return 0; 
        p.comp.forEach(c => { 
            let child = inv[c.cod] || {};
            let st = getVirtualStock(child); 
            let poss = Math.floor(st / (c.can||1)); 
            if(poss < max) max = poss; 
        }); 
        return max === Infinity ? 0 : max; 
    }
    if (p.grupo && inv[p.grupo]) return (inv[p.grupo].stock && inv[p.grupo].stock[sucursalActual]) || 0;
    return (p.stock && p.stock[sucursalActual]) || 0; 
}

// Asegúrate de que la función anterior haya cerrado bien con su llave } antes de pegar esto:

window.descontarStock = function(cod, cantidad) {
    try {
        let cantNum = parseFloat(cantidad) || 0;
        let p = inv[cod];
        if (!p) return;

        let sucReal = String(typeof sucursalActual !== 'undefined' ? sucursalActual : "Matriz").replace(/📍/g, '').trim();
        
        // 🛡️ 1. PRESERVAMOS PROPIEDADES CRÍTICAS (Evitamos que pierda GRANEL)
        let tipoOriginal = p.tipo || "GRANEL";
        if (!p.stock) p.stock = {};

        // 2. Actualización en memoria local
        let stockPrevio = 0;
        if (typeof p.stock === 'object') {
            stockPrevio = parseFloat(p.stock[sucReal]) || 0;
            p.stock[sucReal] = parseFloat((stockPrevio - cantNum).toFixed(3));
        } else {
            stockPrevio = parseFloat(p.stock) || 0;
            p.stock = parseFloat((stockPrevio - cantNum).toFixed(3));
        }

        // Mantenemos la propiedad tipo intacta
        p.tipo = tipoOriginal;

        // Actualizar en variables globales locales
        if (typeof inv !== 'undefined' && inv[cod]) inv[cod].tipo = tipoOriginal;
        if (typeof productos !== 'undefined' && productos[cod]) productos[cod] = p;

        // Guardar respaldo local en LocalStorage
        try {
            if (typeof inv !== 'undefined') localStorage.setItem("pos_inventario_v1", JSON.stringify(inv));
            if (typeof productos !== 'undefined') localStorage.setItem("pos_productos_v1", JSON.stringify(productos));
        } catch(e) {}

        // 3. Actualización en la Nube (Sincronizamos 'productos' e 'inventario' sin borrar propiedades)
        if (typeof db !== 'undefined' && db) {
            
            // Método A: Si usas Firebase Oficial con FieldValue
            if (typeof firebase !== 'undefined' && firebase.firestore && firebase.firestore.FieldValue) {
                let campoStock = `stock.${sucReal}`;
                let payload = {
                    [campoStock]: firebase.firestore.FieldValue.increment(-cantNum),
                    tipo: tipoOriginal // 🔥 Mantenemos el tipo siempre
                };

                db.collection("inventario").doc(String(cod)).set(payload, { merge: true }).catch(e => {});
                db.collection("inventario").doc(String(cod)).set(payload, { merge: true }).catch(e => {});
            } 
            // Método B: Si usas DB local / PocketBase / Alternativa
            else {
                let datosActualizados = {
                    stock: p.stock,
                    tipo: tipoOriginal,
                    nombre: p.nombre || p.nom || "Producto"
                };

                if (typeof db.collection === 'function') {
                    // Usamos UPDATE si existe para no destruir campos
                    if (typeof db.collection("inventario").doc(String(cod)).update === 'function') {
                        db.collection("inventario").doc(String(cod)).update(datosActualizados).catch(() => {
                            db.collection("inventario").doc(String(cod)).set(p, { merge: true });
                        });
                        db.collection("inventario").doc(String(cod)).update(datosActualizados).catch(() => {
                            db.collection("inventario").doc(String(cod)).set(p, { merge: true });
                        });
                    } else {
                        db.collection("inventario").doc(String(cod)).set(p, { merge: true }).catch(e => {});
                        db.collection("inventario").doc(String(cod)).set(p, { merge: true }).catch(e => {});
                    }
                }
            }
        }
    } catch (err) {
        console.error("Error en descontarStock:", err);
    }
};

window.enfocarBuscadorInventario = function() {
    const buscador = document.querySelector('input[placeholder*="Buscar por código o nombre"]');
    if (!buscador) return;
    setTimeout(() => {
        buscador.focus();
        if (buscador.value) buscador.select();
    }, 80);
};
// Funciones de Ajuste Manual de Stock
let codAjusteStock = "";
function abrirAjusteStock(cod) {
    let p = inv[cod];
    if(!p) return;
    if(p.tipo === 'kit') return alert("❌ El stock de los KITS se calcula por sus componentes.");
    codAjusteStock = cod;
    document.getElementById('ajuste_nom').innerText = p.nom;
    document.getElementById('ajuste_stock_actual').innerText = (p.stock && p.stock[sucursalActual]) || 0;
    document.getElementById('ajuste_nuevo_stock').value = "";
    
    const inputPin = document.getElementById('ajuste_admin_pin');
    inputPin.value = "";

    // Si el usuario tiene el permiso "ajuste_sin_pin", ocultamos el PIN
    const pedirPin = !puedeAjustarSinPin();
    inputPin.style.display = pedirPin ? '' : 'none';
    if (inputPin.previousElementSibling) {
        inputPin.previousElementSibling.style.display = pedirPin ? '' : 'none';
    }
    const inputStock = document.getElementById('ajuste_nuevo_stock');
    inputStock.onkeydown = function(e) {
        if (e.key === 'Enter') {
            e.preventDefault();
            if (pedirPin) {
                inputPin.focus();
            } else {
                guardarAjusteStock();
            }
        }
    };

    inputPin.onkeydown = function(e) {
        if (e.key === 'Enter') {
            e.preventDefault();
            guardarAjusteStock();
        }
    };

    document.getElementById('modalAjusteStock').style.display = 'block';
    setTimeout(() => document.getElementById('ajuste_nuevo_stock').focus(), 100);
}


function confirmarReiniciarInv() {
    let pin = document.getElementById('auth_reiniciar_pin').value;
    if (usuariosData["Admin"] && usuariosData["Admin"].pin === pin) {
        if(confirm("⚠️ ¿Estás seguro de poner en CERO todo el stock físico de esta sucursal?")) {
            Object.keys(inv).forEach(k => {
                if(inv[k].stock) inv[k].stock[sucursalActual] = 0; 
                db.collection("inventario").doc(k).set(inv[k]).catch(e=>console.log(e)); 
            });
            renderI();
            document.getElementById('modalAuthReiniciarInv').style.display = 'none';
            alert("🚨 Todo el stock ha sido reseteado a 0.");
        }
    } else {
        alert("❌ PIN Incorrecto.");
        document.getElementById('auth_reiniciar_pin').focus();
    }
}

// Edición de Productos
function abrirEditar(cod) { 
    let p = inv[cod]; 
    document.getElementById('e_cod_original').value = cod; 
    document.getElementById('e_cod').value = cod; 
    document.getElementById('e_dep').value = p.dep || "General"; 
    document.getElementById('e_nom').value = p.nom; 
    document.getElementById('e_tipo').value = p.tipo || 'pieza'; 
    let cReal = p.cos ?? (p.data && p.data.cos) ?? p.costo ?? p.costo_base ?? p.precio_costo ?? 0;
    document.getElementById('e_cos').value = cReal;
    document.getElementById('e_iva').value = p.iva || 0; 
    document.getElementById('e_pv').value = p.pv || 0; 
    document.getElementById('e_pm').value = p.pm || 0; 
    document.getElementById('e_md').value = p.md || 10; 
    document.getElementById('e_gan').value = p.gan || 0; 
    document.getElementById('e_fal').value = (p.sold_without_stock && p.sold_without_stock[sucursalActual]) || 0; 
    
    // 👇 ESTAS SON LAS LÍNEAS NUEVAS QUE FALTABAN 👇
    document.getElementById('e_pm2').value = p.pm2 || 0; 
    document.getElementById('e_md2').value = p.md2 || 24; 
    
    let inputGrupo = document.getElementById('e_grupo');
    if (inputGrupo) inputGrupo.value = p.grupo || ""; 
    
    document.getElementById('modalEditar').style.display = 'block'; 
}

// 🚀 NAVEGACIÓN RÁPIDA CON ENTER EN EDICIÓN DE PRODUCTOS
document.addEventListener('keydown', function(e) {
    if (e.key === 'Enter') {
        let activo = document.activeElement;
        
        // Verificamos si estamos dentro de un recuadro de edición (cuyos IDs empiezan con "e_")
        if (activo && (activo.tagName === 'INPUT' || activo.tagName === 'SELECT') && activo.id.startsWith('e_')) {
            e.preventDefault(); // Evita que la página intente recargarse o hacer cosas raras
            
            // Este es el orden exacto en el que saltará el cursor
            let ordenInputs = [
                'e_cod', 'e_nom', 'e_dep', 'e_tipo', 
                'e_cos', 'e_iva', 'e_gan', 
                'e_pv', 'e_pm', 'e_md', 
                'e_pm2', 'e_md2', 'e_grupo', 'e_fal'
            ];
            
            let indiceActual = ordenInputs.indexOf(activo.id);
            
            if (indiceActual > -1) {
                // Si hay un siguiente campo, saltamos a él
                if (indiceActual < ordenInputs.length - 1) {
                    let siguiente = document.getElementById(ordenInputs[indiceActual + 1]);
                    if (siguiente) {
                        siguiente.focus();
                        // Selecciona el texto automáticamente para que si escribes algo, se reemplace fácil
                        if(typeof siguiente.select === 'function') siguiente.select();
                    }
                } else {
                    // Si presionas Enter en el ÚLTIMO campo, guarda automáticamente
                    if (typeof guardarEdicion === 'function') {
                        guardarEdicion();
                    }
                }
            }
        }
    }
});
function recalcPrecioEdicion() {
    let costo = parseFloat(document.getElementById('e_cos').value) || 0;
    let ganancia = parseFloat(document.getElementById('e_gan').value) || 0;
    let iva = parseFloat(document.getElementById('e_iva').value) || 0;
    let costoReal = costo * (1 + (iva / 100));
    let nuevoPrecio = costoReal * (1 + (ganancia / 100));
    nuevoPrecio = Math.round(nuevoPrecio * 2) / 2;
    document.getElementById('e_pv').value = nuevoPrecio.toFixed(2);
}

function recalcGanEdicion() {
    let costo = parseFloat(document.getElementById('e_cos').value) || 0;
    let precio = parseFloat(document.getElementById('e_pv').value) || 0;
    let iva = parseFloat(document.getElementById('e_iva').value) || 0;
    let costoReal = costo * (1 + (iva / 100));
    if (costoReal > 0) {
        let nuevaGan = ((precio / costoReal) - 1) * 100;
        document.getElementById('e_gan').value = nuevaGan.toFixed(2);
    }
}

async function guardarEdicion() {
    let codViejo = document.getElementById('e_cod_original').value; 
    let codNuevo = document.getElementById('e_cod').value.trim(); 
    let nuevoNom = document.getElementById('e_nom').value.trim();
    let nuevoDep = document.getElementById('e_dep').value.trim() || 'General';
    let nuevoTipo = document.getElementById('e_tipo').value;
    let nuevoCos = parseFloat(document.getElementById('e_cos').value) || 0;
    let nuevoIva = parseFloat(document.getElementById('e_iva').value) || 0;
    let nuevaGan = parseFloat(document.getElementById('e_gan').value) || 0;
    let nuevoPv = parseFloat(document.getElementById('e_pv').value) || 0;
    let nuevoPm = parseFloat(document.getElementById('e_pm').value) || 0;
    let nuevoMd = parseFloat(document.getElementById('e_md').value) || 10;
    let nuevoPm2 = parseFloat(document.getElementById('e_pm2').value) || 0;
    let nuevoMd2 = parseFloat(document.getElementById('e_md2').value) || 24;
    // Capturamos el Código Maestro
    let inputGrupo = document.getElementById('e_grupo');
    let nuevoGrupo = inputGrupo ? inputGrupo.value.trim() : "";

    if(!codNuevo) return alert("❌ El código no puede estar vacío.");
    if(!nuevoNom) return alert("❌ El nombre no puede estar vacío.");
    
    // Validamos que el Maestro exista
    if (nuevoGrupo && !inv[nuevoGrupo]) {
        return alert(`❌ El Código Maestro "${nuevoGrupo}" no existe en el inventario.`);
    }
    if (nuevoGrupo === codNuevo) {
        return alert("❌ Un producto no puede ser maestro de sí mismo.");
    }

    let pO = inv[codViejo] || {};
    let stockReal = 0;
    if (pO.stock && typeof pO.stock === 'object') {
        let suc = typeof sucursalActual !== 'undefined' ? sucursalActual : 'Matriz';
        stockReal = parseFloat(pO.stock[suc]) || 0;
    } else {
        stockReal = parseFloat(pO.stock) || parseFloat(pO.existencia) || parseFloat(pO.can) || 0;
    }

    // 🚀 OBTENEMOS EL NEGOCIO ID PARA QUE POCKETBASE NO RECHACE EL GUARDADO
    let miNegocioId = null;
    if (typeof pb !== 'undefined' && pb.authStore && pb.authStore.model) {
        miNegocioId = pb.authStore.model.negocio_id;
    }
    if (!miNegocioId && typeof localStorage !== 'undefined') {
        miNegocioId = localStorage.getItem('pos_negocio_id_saas');
    }

    if (codNuevo !== codViejo) {
        if (inv[codNuevo]) return alert("⚠️ Código en uso.");
        inv[codNuevo] = JSON.parse(JSON.stringify(inv[codViejo])); 
        inv[codNuevo].nom = nuevoNom; inv[codNuevo].dep = nuevoDep; inv[codNuevo].tipo = nuevoTipo;
        inv[codNuevo].cos = nuevoCos; inv[codNuevo].iva = nuevoIva; inv[codNuevo].gan = nuevaGan;
        inv[codNuevo].pv = nuevoPv; inv[codNuevo].pm = nuevoPm; inv[codNuevo].md = nuevoMd; inv[codNuevo].pm2 = nuevoPm2; inv[codNuevo].md2 = nuevoMd2;
        
        if (nuevoGrupo) inv[codNuevo].grupo = nuevoGrupo;
        else delete inv[codNuevo].grupo;
        
        inv[codNuevo].updatedAt = Date.now(); 
        inv[codNuevo].sync_pendiente = true; // 🛡️ Escudo Anti-Zombies activado
        
        delete inv[codViejo];
        
        // Guardamos en local inmediatamente
        localStorage.setItem("pos_precision_v6", JSON.stringify(inv)); 
        if (window.dbLocal && dbLocal.inventario) {
            await dbLocal.inventario.delete(codViejo).catch(()=>{});
            await dbLocal.inventario.put(inv[codNuevo]).catch(()=>{});
        }
        
        // ☁️ POCKETBASE: Borra el viejo y crea el nuevo
        if (typeof pb !== 'undefined') {
            try {
                let oldRec = await pb.collection('inventario').getFirstListItem(`doc_id="${codViejo}"`, { requestKey: null });
                if (oldRec) await pb.collection('inventario').delete(oldRec.id, { requestKey: null });
            } catch(e) {}
            try {
                // 🔥 SE AGREGA EL negocio_id AL CREAR EL NUEVO CÓDIGO
                await pb.collection('inventario').create({ doc_id: String(codNuevo), data: inv[codNuevo], negocio_id: miNegocioId }, { requestKey: null });
                inv[codNuevo].sync_pendiente = false; 
                localStorage.setItem("pos_precision_v6", JSON.stringify(inv)); 
                if (window.dbLocal && dbLocal.inventario) await dbLocal.inventario.put(inv[codNuevo]).catch(()=>{});
            } catch(e) { console.warn("Queda pendiente en Sincronizador Fantasma:", e); }
        } else if (typeof db !== 'undefined') {
            db.collection("inventario").doc(String(codViejo)).delete();
            db.collection("inventario").doc(String(codNuevo)).set(inv[codNuevo])
              .then(() => { inv[codNuevo].sync_pendiente = false; localStorage.setItem("pos_precision_v6", JSON.stringify(inv)); });
        }
        alert("✅ Código y producto actualizados");
    } else {
        inv[codViejo].nom = nuevoNom; inv[codViejo].dep = nuevoDep; inv[codViejo].tipo = nuevoTipo;
        inv[codViejo].cos = nuevoCos; inv[codViejo].iva = nuevoIva; inv[codViejo].gan = nuevaGan;
        inv[codViejo].pv = nuevoPv; inv[codViejo].pm = nuevoPm; inv[codViejo].md = nuevoMd; inv[codViejo].pm2 = nuevoPm2; inv[codViejo].md2 = nuevoMd2;
        
        if (nuevoGrupo) inv[codViejo].grupo = nuevoGrupo;
        else delete inv[codViejo].grupo;
        
        inv[codViejo].updatedAt = Date.now();
        inv[codViejo].sync_pendiente = true; // 🛡️ Escudo Anti-Zombies activado
        
        // 🔥 SOLUCIÓN 1: SE DESCOMENTÓ ESTA LÍNEA PARA QUE GUARDE EN LOCAL SÍ O SÍ
        localStorage.setItem("pos_precision_v6", JSON.stringify(inv)); 
        if (window.dbLocal && dbLocal.inventario) await dbLocal.inventario.put(inv[codViejo]).catch(()=>{});
        
        // ☁️ POCKETBASE: Actualiza el existente
        if (typeof pb !== 'undefined') {
            try {
                let rec = await pb.collection('inventario').getFirstListItem(`doc_id="${codViejo}"`, { requestKey: null });
                // 🔥 SOLUCIÓN 2: SE AGREGA negocio_id AL ACTUALIZAR
                await pb.collection('inventario').update(rec.id, { data: inv[codViejo], negocio_id: miNegocioId }, { requestKey: null });
                inv[codViejo].sync_pendiente = false;
                localStorage.setItem("pos_precision_v6", JSON.stringify(inv)); 
                if (window.dbLocal && dbLocal.inventario) await dbLocal.inventario.put(inv[codViejo]).catch(()=>{});
            } catch(e) {
                try { 
                    // 🔥 SE AGREGA negocio_id POR SI EL PRODUCTO NO EXISTÍA EN LA NUBE
                    await pb.collection('inventario').create({ doc_id: String(codViejo), data: inv[codViejo], negocio_id: miNegocioId }, { requestKey: null }); 
                    inv[codViejo].sync_pendiente = false;
                    localStorage.setItem("pos_precision_v6", JSON.stringify(inv));
                    if (window.dbLocal && dbLocal.inventario) await dbLocal.inventario.put(inv[codViejo]).catch(()=>{});
                } catch(err){ console.warn("Queda pendiente en Sincronizador Fantasma:", err); }
            }
        } else if (typeof db !== 'undefined') {
            db.collection("inventario").doc(String(codViejo)).set(inv[codViejo])
              .then(() => { inv[codViejo].sync_pendiente = false; localStorage.setItem("pos_precision_v6", JSON.stringify(inv)); });
        }
        alert("✅ Precios guardados");
    }
    
    let codAuditar = (codNuevo !== codViejo) ? codNuevo : codViejo;
    if (typeof registrarEnKardex === 'function') {
        registrarEnKardex(codAuditar, nuevoNom, "EDICIÓN", 0, nuevoPv, nuevoCos, stockReal, stockReal);
    }
    
    if(typeof cerrarModales === 'function') cerrarModales(); 
    if(typeof renderTablaInventario === 'function') renderTablaInventario();
    if (typeof enfocarBuscadorInventario === 'function') enfocarBuscadorInventario();
}
async function eliminarProductoDesdeEdicion() {
    let cod = document.getElementById('e_cod_original').value;
    if (!cod || !inv[cod]) return alert("❌ No se encontró el producto.");

    let pO = inv[cod];
    let nom = pO.nom || "Desconocido";

    // Pedimos confirmación extrema para evitar accidentes
    if (!confirm(`⚠️ ¿Estás COMPLETAMENTE SEGURO de eliminar "${nom}" del inventario?\nEsta acción borrará el producto de la nube.`)) return;

    // 📸 FOTOGRAFÍA (Leemos el stock antes de que el producto desaparezca)
    let sucursalActiva = typeof sucursalActual !== 'undefined' ? sucursalActual : (localStorage.getItem('pos_sucursal_activa') || 'San Martin');
    let stockReal = 0;
    if (pO.stock && typeof pO.stock === 'object') {
        stockReal = parseFloat(pO.stock[sucursalActiva]) || 0;
    } else {
        stockReal = parseFloat(pO.stock) || parseFloat(pO.existencia) || parseFloat(pO.can) || 0;
    }

    // 1. Lo borramos localmente de la RAM y LocalStorage
    delete inv[cod];
    try { localStorage.setItem("pos_precision_v6", JSON.stringify(inv)); } catch(e) {}

    // 2. Lo borramos de la base de datos local (Dexie)
    if (window.dbLocal && dbLocal.inventario) {
        await dbLocal.inventario.delete(String(cod)).catch(e => console.warn("Error al borrar de Dexie:", e));
    }

    // 3. Lo borramos de la nube (PocketBase)
    if (typeof pb !== 'undefined' && navigator.onLine) {
        try {
            // Buscamos el ID interno de PocketBase usando el código de barras (doc_id)
            let rec = await pb.collection('inventario').getFirstListItem(`doc_id="${cod}"`, { requestKey: null });
            if (rec) {
                await pb.collection('inventario').delete(rec.id, { requestKey: null });
            }
        } catch (e) {
            console.warn("El producto ya no existía en la nube o hubo un fallo de conexión:", e);
        }
    } else if (typeof db !== 'undefined' && typeof db.collection === 'function') {
        // Fallback en caso de que quede algún rastro de Firebase
        try { db.collection("inventario").doc(String(cod)).delete(); } catch(e) {}
    }

    alert("🗑️ Producto eliminado exitosamente.");

    // 🌟 KARDEX: Registramos la muerte del producto (Cantidad en negativo, Stock Después = 0)
    if (typeof registrarEnKardex === 'function') {
        registrarEnKardex(cod, nom, "AJUSTE", -stockReal, pO.pv || 0, pO.cos || 0, stockReal, 0);
    }

    // Cerramos y refrescamos la interfaz
    if (typeof cerrarModales === 'function') cerrarModales();
    if (typeof renderTablaInventario === 'function') renderTablaInventario();
    if (typeof filtrarInventario === 'function') filtrarInventario();
     if (typeof enfocarBuscadorInventario === 'function') enfocarBuscadorInventario();
}
//Comienza el Bloque de Importacion Masiva
// Opciones disponibles para mapear
const CAMPOS_IMPORT = [
    { val: "",      label: "🚫 Ignorar" },
    { val: "cod",   label: "🔑 Código (Req)" },
    { val: "nom",   label: "📦 Nombre" },
    { val: "dep",   label: "📁 Departamento" },
    { val: "tipo",  label: "⚖️ Tipo (pieza/granel)" },
    { val: "cos",   label: "💵 Costo" },
    { val: "pv",    label: "🏷️ P. Venta" },
    { val: "pm",    label: "🏪 P. Mayoreo" },
    { val: "md",    label: "🔢 Min. Mayoreo" },
    { val: "gan",   label: "📈 % Ganancia" },
    { val: "iva",   label: "🧾 % IVA" },
    { val: "stock", label: "📊 Inventario (Stock)" }
];

const ORDEN_DEFAULT = ["cod", "nom", "dep", "tipo", "cos", "pv", "pm", "md", "gan", "stock"];

// 1. Carga tus sucursales oficiales y selecciona la sucursal activa del POS
function cargarSucursalesEnImportacion() {
    const selImport = document.getElementById('import_sucursal');
    if (!selImport) return;

    const actual = window.sucursalActual
        || localStorage.getItem('pos_sucursal_actual')
        || localStorage.getItem('pos_sucursal_v1')
        || localStorage.getItem('pos_sucursal');

    let sucursales = [];
    try {
        const guardadas = JSON.parse(localStorage.getItem('pos_lista_sucursales') || '[]');
        if (Array.isArray(guardadas)) sucursales = guardadas.filter(Boolean);
    } catch (_) {}

    if (sucursales.length === 0) {
        const uiSuc = document.getElementById('ui_sucursal');
        if (uiSuc) {
            sucursales = Array.from(uiSuc.options)
                .map(o => o.value)
                .filter(v => v && v.toLowerCase() !== 'todas');
        }
    }

    if (actual && !sucursales.includes(actual)) sucursales.unshift(actual);
    if (sucursales.length === 0) sucursales = ['Principal'];

    selImport.innerHTML = sucursales
        .map(suc => `<option value="${suc}">${suc}</option>`)
        .join('');

    if (actual) selImport.value = actual;
}

// 2. Detecta columnas al pegar sin borrar las que el usuario marcó como "Ignorar"
function detectarColumnasImportacion() {
    cargarSucursalesEnImportacion();

    const text = document.getElementById('import_data')?.value.trim() || '';
    const grid = document.getElementById('mapeo_grid');
    const info = document.getElementById('col_detectadas_info');
    if (!grid || !info) return;

    const prevSelections = {};
    grid.querySelectorAll('select').forEach((sel, i) => {
        prevSelections[i] = sel.value;
    });

    const primeraFila = text ? text.split('\n')[0].split('\t') : [];
    const numCols = Math.max(primeraFila.length, text ? 1 : 9);

    info.textContent = text ? `${primeraFila.length} columna(s) detectada(s)` : 'Orden sugerido por defecto';

    let html = '';
    for (let i = 0; i < numCols; i++) {
        const valorEjemplo = primeraFila[i] ? primeraFila[i].trim().substring(0, 14) : `Columna ${i + 1}`;
        const yaElegido = Object.prototype.hasOwnProperty.call(prevSelections, i);

        let sugerido = yaElegido ? prevSelections[i] : (ORDEN_DEFAULT[i] || '');
        if (!yaElegido && primeraFila[i]) {
            const h = primeraFila[i].toLowerCase().trim();
            if (h.includes('cod') || h.includes('sku') || h.includes('clave')) sugerido = 'cod';
            else if (h.includes('nom') || h.includes('desc') || h.includes('prod')) sugerido = 'nom';
            else if (h.includes('dep') || h.includes('cat') || h.includes('fam')) sugerido = 'dep';
            else if (h.includes('cost')) sugerido = 'cos';
            else if (h.includes('may')) sugerido = 'pm';
            else if (h.includes('vent') || h.includes('prec') || h.includes('pvp')) sugerido = 'pv';
            else if (h.includes('inv') || h.includes('stock') || h.includes('exist') || h.includes('cant')) sugerido = 'stock';
        }

        const optionsHtml = CAMPOS_IMPORT.map(c =>
            `<option value="${c.val}" ${c.val === sugerido ? 'selected' : ''}>${c.label}</option>`
        ).join('');

        html += `
            <div style="background:#fff; padding:4px 6px; border-radius:6px; border:1px solid #e6dbb9;">
                <div style="font-size:10px; color:#666; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;" title="${valorEjemplo}">
                    <b>Col ${i + 1}:</b> ${valorEjemplo}
                </div>
                <select class="col-map-select" data-col="${i}" style="width:100%; font-size:11px; padding:2px; margin-top:2px; border:1px solid #ccc; border-radius:4px; font-weight:bold;">
                    ${optionsHtml}
                </select>
            </div>
        `;
    }
    grid.innerHTML = html;
}

// 3. Sincronizar sucursal al abrir #modalImport (compatible con position: fixed) y al cambiar #ui_sucursal
document.addEventListener('DOMContentLoaded', () => {
    detectarColumnasImportacion();

    const modalImportEl = document.getElementById('modalImport');
    if (modalImportEl) {
        const observerModal = new MutationObserver(() => {
            if (window.getComputedStyle(modalImportEl).display !== 'none') {
                cargarSucursalesEnImportacion();
            }
        });
        observerModal.observe(modalImportEl, { attributes: true, attributeFilter: ['style', 'class'] });
    }

    const uiSuc = document.getElementById('ui_sucursal');
    if (uiSuc) {
        uiSuc.addEventListener('change', () => setTimeout(cargarSucursalesEnImportacion, 50));
    }
});

// 4. Importación masiva a RAM + IndexedDB + PocketBase + Kardex ("CARGA INICIAL")
async function procesarImportacion() {
    const textarea = document.getElementById('import_data');
    const text = textarea ? textarea.value.trim() : '';
    if (!text) return alert("⚠️ Pega los datos primero.");

    const negocioId = pb?.authStore?.model?.negocio_id || localStorage.getItem('pos_negocio_id_saas');
    if (!negocioId) return alert("⚠️ No se detectó sesión activa de negocio.");

    const mapa = {};
    let tieneCodigo = false;
    document.querySelectorAll('.col-map-select').forEach(sel => {
        const colIdx = parseInt(sel.dataset.col, 10);
        if (sel.value) {
            mapa[colIdx] = sel.value;
            if (sel.value === 'cod') tieneCodigo = true;
        }
    });

    if (!tieneCodigo) {
        return alert("⚠️ Debes asignar al menos una columna como '🔑 Código (Req)'.");
    }

    const sucursalDestino = document.getElementById('import_sucursal')?.value
        || window.sucursalActual
        || localStorage.getItem('pos_sucursal_actual')
        || 'Principal';

    const cajeroActivo = document.getElementById('login_user')?.value
        || window.cajeroActual
        || pb?.authStore?.model?.nombrePersonal
        || 'Admin';

    const cleanNum = (val) => {
        if (val === undefined || val === null || String(val).trim() === '') return null;
        let limpio = String(val).replace(/[$\s]/g, '');
        if (limpio.includes(',') && limpio.includes('.')) {
            limpio = limpio.replace(/,/g, '');
        } else {
            limpio = limpio.replace(',', '.');
        }
        const n = parseFloat(limpio);
        return isNaN(n) ? null : n;
    };

    const headersIgnorar = ['código', 'codigo', 'sku', 'clave', 'cod'];
    const filas = text.split('\n');
    const ahoraMs = Date.now();
    const ahoraDate = new Date();
    const fechaStr = `${ahoraDate.getFullYear()}-${String(ahoraDate.getMonth() + 1).padStart(2, '0')}-${String(ahoraDate.getDate()).padStart(2, '0')}`;
    const horaStr = `${ahoraDate.getHours()}:${String(ahoraDate.getMinutes()).padStart(2, '0')}:${String(ahoraDate.getSeconds()).padStart(2, '0')}`;

    let countNuevos = 0;
    let countActualizados = 0;
    const productosAProcesar = [];
    const movimientosKardex = [];

    for (let i = 0; i < filas.length; i++) {
        if (!filas[i].trim()) continue;
        const cols = filas[i].split('\t');

        const d = {};
        for (const [colIdx, campo] of Object.entries(mapa)) {
            if (cols[colIdx] !== undefined) {
                d[campo] = cols[colIdx].trim();
            }
        }

        const cod = d.cod;
        if (!cod || headersIgnorar.includes(cod.toLowerCase())) continue;

        const esNuevo = !inv[cod];
        const rawPrev = (!esNuevo && inv[cod].stock && typeof inv[cod].stock === 'object')
            ? inv[cod].stock[sucursalDestino]
            : 0;
        const stockAntes = Number(rawPrev) || 0;

        if (esNuevo) {
            inv[cod] = {
                id: cod,
                cod: cod,
                nom: 'Producto Importado',
                dep: 'General',
                tipo: 'pieza',
                cos: 0,
                cos_promedio: 0,
                pv: 0,
                pm: 0,
                pm2: 0,
                md: 10,
                md2: 24,
                gan: 0,
                iva: 0,
                can: 0,
                negocio_id: negocioId,
                inv_sucursales: {},
                stock: {},
                comp: [],
                sold_without_stock: {},
                updatedAt: ahoraMs
            };
            countNuevos++;
        } else {
            inv[cod].id = cod;
            inv[cod].cod = cod;
            inv[cod].negocio_id = negocioId;
            inv[cod].updatedAt = ahoraMs;
            countActualizados++;
        }

        if (d.nom) inv[cod].nom = d.nom;
        if (d.dep) inv[cod].dep = d.dep;

        if (d.tipo) {
            const tipoRaw = d.tipo.toLowerCase();
            inv[cod].tipo = (tipoRaw === 'granel' || tipoRaw === 'kit') ? tipoRaw : 'pieza';
        }

        if (d.cos !== undefined) {
            const val = cleanNum(d.cos);
            if (val !== null) {
                inv[cod].cos = val;
                if (esNuevo || !inv[cod].cos_promedio) inv[cod].cos_promedio = val;
            }
        }

        if (d.pv !== undefined) {
            const val = cleanNum(d.pv);
            if (val !== null) {
                inv[cod].pv = val;
                if (esNuevo && d.pm === undefined) inv[cod].pm = val;
            }
        }

        if (d.pm !== undefined) {
            const val = cleanNum(d.pm);
            if (val !== null) inv[cod].pm = val;
        }

        if (d.md !== undefined) {
            const val = cleanNum(d.md);
            if (val !== null) inv[cod].md = parseInt(val, 10) || 10;
        }

        if (d.gan !== undefined) {
            const val = cleanNum(d.gan);
            if (val !== null) inv[cod].gan = val;
        } else if (esNuevo && inv[cod].cos > 0 && inv[cod].pv > 0) {
            inv[cod].gan = Number((((inv[cod].pv - inv[cod].cos) / inv[cod].cos) * 100).toFixed(2));
        }

        if (d.iva !== undefined) {
            const val = cleanNum(d.iva);
            if (val !== null) inv[cod].iva = val;
        }

        // Aplicar existencia en la sucursal elegida y generar movimiento en Kardex
        if (d.stock !== undefined) {
            const cant = cleanNum(d.stock);
            if (cant !== null) {
                if (!inv[cod].stock || typeof inv[cod].stock !== 'object') inv[cod].stock = {};
                inv[cod].stock[sucursalDestino] = cant;

                const diferencia = Number((cant - stockAntes).toFixed(4));
                if (diferencia !== 0 || esNuevo) {
                    movimientosKardex.push({
                        id: `${ahoraMs}_${i}`,
                        fecha: fechaStr,
                        hora: horaStr,
                        tipo: 'CARGA INICIAL',
                        codigo: cod,
                        nombre: inv[cod].nom,
                        cantidad: diferencia,
                        costo: inv[cod].cos || 0,
                        precio: inv[cod].pv || 0,
                        stock_antes: stockAntes,
                        stock_despues: cant,
                        sucursal: sucursalDestino,
                        cajero: cajeroActivo
                    });
                }
            }
        }

        productosAProcesar.push(inv[cod]);
    }

    if (productosAProcesar.length === 0) {
        return alert("⚠️ No se encontraron filas válidas para importar.");
    }

    const btnGuardar = document.querySelector('#modalImport button[onclick*="procesarImportacion"]');
    const textoOriginalBtn = btnGuardar ? btnGuardar.innerHTML : '';
    if (btnGuardar) btnGuardar.disabled = true;

    let fallidosPB = 0;
    const TAM_LOTE = 15;

    try {
        // 5. Respaldo inmediato en IndexedDB (`dbLocal`)
        if (typeof dbLocal !== 'undefined') {
            if (dbLocal.productos) await dbLocal.productos.bulkPut(productosAProcesar);
            if (dbLocal.kardex && movimientosKardex.length > 0) {
                await dbLocal.kardex.bulkPut(movimientosKardex);
            }
        }

        // 6. Sincronización a PocketBase (`inventario`) en lotes de 15
        for (let i = 0; i < productosAProcesar.length; i += TAM_LOTE) {
            const lote = productosAProcesar.slice(i, i + TAM_LOTE);
            if (btnGuardar) {
                btnGuardar.innerHTML = `⏳ Guardando inventario (${Math.min(i + TAM_LOTE, productosAProcesar.length)}/${productosAProcesar.length})...`;
            }

            await Promise.allSettled(lote.map(async (prod) => {
                const { pb_id, sync_pendiente, ...resto } = prod;
                const dataLimpia = typeof limpiarProductoParaNube === 'function'
                    ? limpiarProductoParaNube(resto)
                    : resto;

                const payload = {
                    negocio_id: negocioId,
                    doc_id: prod.cod,
                    data: dataLimpia
                };

                try {
                    if (pb_id) {
                        await pb.collection('inventario').update(pb_id, payload, { requestKey: null });
                    } else {
                        const creado = await pb.collection('inventario').create(payload, { requestKey: null });
                        prod.pb_id = creado.id;
                    }
                    delete prod.sync_pendiente;
                } catch (_) {
                    try {
                        const codEsc = String(prod.cod).replace(/"/g, '\\"');
                        const existente = await pb.collection('inventario').getFirstListItem(
                            `negocio_id = "${negocioId}" && doc_id = "${codEsc}"`,
                            { requestKey: null }
                        );
                        await pb.collection('inventario').update(existente.id, payload, { requestKey: null });
                        prod.pb_id = existente.id;
                        delete prod.sync_pendiente;
                    } catch (_) {
                        prod.sync_pendiente = true;
                        fallidosPB++;
                    }
                }
            }));
        }

        // 7. Sincronización de movimientos `CARGA INICIAL` a PocketBase (`kardex`)
        for (let i = 0; i < movimientosKardex.length; i += TAM_LOTE) {
            const loteK = movimientosKardex.slice(i, i + TAM_LOTE);
            if (btnGuardar) {
                btnGuardar.innerHTML = `📊 Registrando Kardex (${Math.min(i + TAM_LOTE, movimientosKardex.length)}/${movimientosKardex.length})...`;
            }

            await Promise.allSettled(loteK.map(mov =>
                pb.collection('kardex').create({
                    negocio_id: negocioId,
                    doc_id: mov.id,
                    stock_antes: mov.stock_antes,
                    stock_despues: mov.stock_despues,
                    data: mov
                }, { requestKey: null })
            ));
        }

        // Guardar `pb_id` obtenidos en IndexedDB
        if (typeof dbLocal !== 'undefined' && dbLocal.productos) {
            await dbLocal.productos.bulkPut(productosAProcesar);
        }

        if (typeof renderI === 'function') renderI();
        if (typeof cargarKardexLocal === 'function') await cargarKardexLocal();
        if (typeof cargarHistorialKardex === 'function') cargarHistorialKardex();
        if (typeof cerrarModales === 'function') cerrarModales();

        if (textarea) textarea.value = '';
        detectarColumnasImportacion();

        alert(
            `✅ Importación completada en [${sucursalDestino}].\n\n` +
            `• Nuevos: ${countNuevos}\n` +
            `• Actualizados: ${countActualizados}\n` +
            `• Registros en Kardex (CARGA INICIAL): ${movimientosKardex.length}` +
            (fallidosPB > 0 ? `\n⚠️ ${fallidosPB} producto(s) quedaron marcados como sync_pendiente.` : '')
        );
    } finally {
        if (btnGuardar) {
            btnGuardar.disabled = false;
            btnGuardar.innerHTML = textoOriginalBtn || '✅ GUARDAR EN CATÁLOGO';
        }
    }
}  
//Termina el bloque de importacion masiva

// ====================================================================
// === MÓDULO DE VENTAS (V-TAB) ===
// ====================================================================
function handleVenta(e) { 
    if(e.key === 'Enter') { 
        try {
            let codOriginal = document.getElementById('v_cod').value.trim(); 
            if(!codOriginal) return;

            // 🎟️ DETECTOR DE TICKETS DE CREMERÍA
            if(codOriginal.startsWith('-')) {
                console.log("📡 Buscando ticket en PocketBase...");
                pb.collection('tickets_cremeria').getFirstListItem(`doc_id="${codOriginal}"`)
                .then(async (record) => {
                    let ticket = record.data || record;
                    let miSucursal = (typeof sucursalActual !== 'undefined') ? sucursalActual : 'General';
                    if (ticket.sucursal && ticket.sucursal !== miSucursal && ticket.sucursal !== 'Todas') {
                        alert(`⚠️ ALERTA: Este ticket pertenece a la sucursal "${ticket.sucursal}". No puedes cobrarlo aquí.`);
                        document.getElementById('v_cod').value = "";
                        return; 
                    }

                    let inventarioReal = (typeof inv !== 'undefined') ? inv : (window.inv || {});
                    ticket.articulos.forEach(item => {
                        let pOriginal = inventarioReal[item.id];
                        let codMaestro = (pOriginal && pOriginal.grupo && inventarioReal[pOriginal.grupo]) ? pOriginal.grupo : item.id;
                        let tipoProd = pOriginal ? (pOriginal.tipo || 'pieza') : 'pieza';
                        
                        let idxVenta = carV.findIndex(x => x.cod === item.id);
                        if (idxVenta > -1) {
                            carV[idxVenta].can += item.can;
                        } else {
                            carV.push({
                                cod: item.id, nom: item.nom, can: item.can, 
                                tipo: tipoProd, maestro_cod: codMaestro 
                            });
                        }
                    });
                    
                    await pb.collection('tickets_cremeria').delete(record.id).catch(()=>{});
                    if(typeof renderV === 'function') renderV();
                    document.getElementById('v_cod').value = "";
                })
                .catch((err) => {
                    alert("⚠️ El ticket " + codOriginal + " no existe en la nube, no hay internet, o ya fue cobrado.");
                    document.getElementById('v_cod').value = "";
                });
                return; 
            }
            
            let pOriginal = inv[codOriginal];
            if(!pOriginal) { 
                document.getElementById('pnf_cod').innerText = codOriginal;
                document.getElementById('modalProdNoEncontrado').style.display = 'block';
                return; 
            } 
            
            let pMaestro = typeof obtenerProductoMaestro === 'function' ? obtenerProductoMaestro(codOriginal) : inv[codOriginal];
            let hoy = typeof getFechaLocal === 'function' ? getFechaLocal() : new Date().toISOString().split('T')[0]; 
            let promoAgotada = null;
            
            if(typeof promociones !== 'undefined' && Array.isArray(promociones)) { 
                promoAgotada = promociones.find(pr => 
                    pr && (pr.cod === codOriginal || pr.cod === pMaestro.grupo || pr.cod === pMaestro.doc_id) && 
                    (!pr.sucursal || pr.sucursal === 'Todas' || pr.sucursal === sucursalActual) && 
                    ( (pr.fecha_fin && hoy > pr.fecha_fin) || (pr.limite > 0 && (pr.usadas||0) >= pr.limite) )
                ); 
            }
            
            // 🛑 SI LA PROMOCIÓN SE AGOTÓ, MOSTRAMOS LA ALERTA Y CORTAMOS
            if (promoAgotada && !carV.some(item => item.cod === codOriginal)) { 
                document.getElementById('pa_nom').innerText = pOriginal.nom || 'Producto'; 
                document.getElementById('btn_cerrar_pa').setAttribute('data-cod', codOriginal);
                
                // Vaciamos el input para matar el bucle
                document.getElementById('v_cod').value = ""; 

                // Enciende la ventana visualmente
                document.getElementById('modalPromoAgotada').style.display = 'block'; 
                
                setTimeout(() => document.getElementById('btn_cerrar_pa').focus(), 100); 
                return; 
            }
            
            // Si la promoción sigue vigente o no tiene, el flujo continúa normal:
            procesarEntradaProducto(codOriginal, pOriginal, pMaestro);
        
        } catch(err) { 
            console.error(err); 
            alert("Error al escanear: " + err.message); 
        }
    } 
}

// 📦 FUNCIÓN AISLADA PARA METER PRODUCTOS (Se usa tanto en el flujo normal como después de cerrar la alerta)
window.procesarEntradaProducto = function(codOriginal, pOriginal, pMaestro) {
    if(pMaestro.tipo === 'granel') { 
        if (typeof abrirGranel === 'function') abrirGranel(codOriginal); 
    } else { 
        let i = carV.findIndex(x => x.cod === codOriginal); 
        if(i > -1) { 
            carV[i].can++; 
            focusVentaIndex = i; 
        } else { 
            carV.push({
                cod: codOriginal, 
                nom: pOriginal.nom || 'Producto', 
                can: 1, 
                tipo: pMaestro.tipo || 'pieza',
                maestro_cod: (pOriginal.grupo && inv[pOriginal.grupo]) ? pOriginal.grupo : codOriginal 
            }); 
            focusVentaIndex = carV.length - 1; 
        } 
        if (typeof renderV === 'function') renderV(); 
    }
    let inputCod = document.getElementById('v_cod');
    if (inputCod) inputCod.value = ""; 
};
// 2. Anclaje a window
window.procesarEntradaProducto = procesarEntradaProducto;
function irARegistrarProdVenta() {
    let cod = document.getElementById('pnf_cod').innerText;
    cerrarModales();
    document.getElementById('btn_c-tab').click();
    document.getElementById('c_cod').value = cod;
    handleCompraScan({key: 'Enter'});
}

function cerrarModalNoEncontrado() {
    cerrarModales();
    document.getElementById('v_cod').value = '';
    document.getElementById('v_cod').focus();
}

window.renderV = function() { 
    try {
        let t = 0; let hoy = getFechaLocal();
        document.getElementById('v_lista').innerHTML = carV.map((x, i) => { 
            
            // 🌟 MAGIA MAESTRO-ESPEJO: Identificamos quién manda sobre este código
            let pOriginal = inv[x.cod] || {}; 
            let codMaestro = x.maestro_cod || (pOriginal.grupo && inv[pOriginal.grupo] ? pOriginal.grupo : x.cod);
            let pMaestro = inv[codMaestro] || pOriginal;
            
            // Extraemos las reglas de negocio directamente del Maestro
let minM = parseFloat(pMaestro.md) || 10; 
let minM2 = parseFloat(pMaestro.md2) || 0; // NUEVO: Mínimo Mayoreo 2

let precioVentaNormal = parseFloat(pMaestro.pv) || 0;
if (pMaestro.pre_sucursales && pMaestro.pre_sucursales[sucursalActual] !== undefined) precioVentaNormal = parseFloat(pMaestro.pre_sucursales[sucursalActual]);

let precioMayoreo1 = parseFloat(pMaestro.pm) || precioVentaNormal;
let precioMayoreo2 = parseFloat(pMaestro.pm2) || precioMayoreo1; // NUEVO: Precio Mayoreo 2

let cantidadItems = parseFloat(x.can) || 1;
let subtotalNormal = cantidadItems * precioVentaNormal;
let subtotalMayoreo = subtotalNormal;
let tipoMayoreoAplicado = "";

// CASCADA DE PRECIOS: De mayor a menor
if (forceWholesale) {
    if (minM2 > 0 && cantidadItems >= minM2) {
        // Alcanzó el Súper Mayoreo 2
        subtotalMayoreo = cantidadItems * precioMayoreo2;
        tipoMayoreoAplicado = "SÚPER MAYOREO 2";
    } else if (cantidadItems >= minM) {
        // Alcanzó el Mayoreo 1 Normal
        subtotalMayoreo = cantidadItems * precioMayoreo1;
        tipoMayoreoAplicado = "MAYOREO";
    }
}

let aplicaMayoreo = (tipoMayoreoAplicado !== "");
            let subtotalPromo = subtotalNormal;
            let promoActiva = null;
            if(Array.isArray(promociones)) {
                // Buscamos si hay promo para el código específico o para su Maestro
                promoActiva = promociones.find(pr => pr && (pr.cod === x.cod || pr.cod === codMaestro) && (!pr.sucursal || pr.sucursal === 'Todas' || pr.sucursal === sucursalActual) && pr.fecha_ini <= hoy && (!pr.fecha_fin || pr.fecha_fin >= hoy) && (pr.limite === 0 || (pr.usadas||0) < pr.limite));
            }

            if (promoActiva) {
                if (promoActiva.tipo === 'desc') {
                    let cantA = x.can||1; 
                    if((promoActiva.limite||0) > 0) { 
                        let disp = promoActiva.limite - (promoActiva.usadas||0); 
                        if(cantA > disp) cantA = disp; 
                    } 
                    subtotalPromo = (cantA * (precioVentaNormal * (1 - (promoActiva.desc||0)/100))) + (((x.can||1) - cantA) * precioVentaNormal); 
                } else if (promoActiva.tipo === 'nxm') {
                    let nVal = promoActiva.n || 1; 
                    let grupos = Math.floor((x.can||1) / nVal); 
                    let sueltos = (x.can||1) % nVal; 
                    if((promoActiva.limite||0) > 0) { 
                        let disp = promoActiva.limite - (promoActiva.usadas||0); 
                        if(grupos > disp) { sueltos += (grupos - disp) * nVal; grupos = disp; } 
                    } 
                    subtotalPromo = (grupos * (promoActiva.m||0) * precioVentaNormal) + (sueltos * precioVentaNormal); 
                }
            }

            let s = subtotalNormal;
            let badge = x.tipo==='kit'?'<span class="badge-kit">KIT</span>':'';
            
            if (aplicaMayoreo && subtotalMayoreo < s) {
                s = subtotalMayoreo;
                badge += `<span class="badge-kit" style="background:var(--warning); color:#000;">MAYOREO</span>`;
            }

            if (promoActiva && subtotalPromo < s) {
                s = subtotalPromo;
                badge = x.tipo==='kit'?'<span class="badge-kit">KIT</span>':'';
                if(promoActiva.tipo === 'desc') badge += `<span class="badge-kit" style="background:var(--promo)">-${promoActiva.desc}%</span>`; 
                if(promoActiva.tipo === 'nxm') badge += `<span class="badge-kit" style="background:var(--promo)">${promoActiva.n}x${promoActiva.m}</span>`; 
            }

            if (x.esGranelMontoExacto !== undefined) {
                s = parseFloat(x.esGranelMontoExacto); 
                if (promoActiva && promoActiva.tipo === 'desc') badge += `<span class="badge-kit" style="background:var(--promo)">-${promoActiva.desc}%</span>`; 
            } else if (x.precioManual !== undefined) {
                s = (x.can||1) * x.precioManual; 
                badge = `<span class="badge-kit" style="background:var(--d);">MANUAL</span>`;
            }
            
            let p = s / (x.can || 1); 
            x.subtotalCalculado = s; // 👈 Guardamos el subtotal real de pantalla
            t += s; 
            
            // Conservamos el nombre original del producto escaneado
            let printName = x.nom || 'Producto'; 
            let unitPrice = p.toFixed(2);
            let isFocused = (i === focusVentaIndex);
            let bgRow = isFocused ? 'background:#e0f0ff; border-left: 4px solid var(--p);' : '';
            
            return `<tr style="${bgRow}">
                <td>${isFocused ? '👉 ' : ''}${printName} ${badge}</td>
                <td><input type="number" value="${x.can}" style="width:60px" onchange="carV[${i}].can=parseFloat(this.value)||1; delete carV[${i}].esGranelMontoExacto; window.renderV(); document.getElementById('v_cod').focus();"></td>
                <td>$<input type="number" value="${unitPrice}" style="width:80px; font-weight:bold; color:var(--p); border: 1px solid #ccc; padding: 5px; border-radius: 4px;" onchange="carV[${i}].precioManual=parseFloat(this.value)||0; delete carV[${i}].esGranelMontoExacto; window.renderV(); document.getElementById('v_cod').focus();"></td>
                <td>$${s.toFixed(2)}</td>
                <td><button style="background:var(--danger); color:white; border:none; padding:5px 10px; border-radius:5px; cursor:pointer;" onclick="window.borrarArticuloVenta(${i})">✕</button></td>
            </tr>`;
        }).join(''); 

        t = Math.round(t * 2) / 2; 
       document.getElementById('v_total').innerText = t.toFixed(2);

        // Contador de Artículos
        let totalArticulos = carV.reduce((acc, x) => acc + (parseFloat(x.can) || 1), 0);
        let divContador = document.getElementById('v_contador_articulos');
        if (!divContador) {
            let totalDOM = document.getElementById('v_total');
            if (totalDOM && totalDOM.parentNode) {
                divContador = document.createElement('div');
                divContador.id = 'v_contador_articulos';
                divContador.style = "font-size: 16px; color: var(--p); font-weight: bold; margin-top: 8px;";
                totalDOM.parentNode.appendChild(divContador);
            }
        }
        if (divContador) divContador.innerHTML = `<i class="fa-solid fa-cart-shopping"></i> Total Artículos: ${Math.round(totalArticulos * 100) / 100}`;

    } catch(err) { console.error("Error renderizando lista:", err); }
    // 📜 AUTO-SCROLL AISLADO: Crea una caja independiente para la tabla
        setTimeout(() => {
            let tbody = document.getElementById('v_lista');
            if (tbody) {
                let tabla = tbody.closest('table');
                
                // 1. Si la tabla no tiene nuestra caja especial, se la construimos
                if (tabla && tabla.parentElement.id !== 'caja-scroll-tabla') {
                    let caja = document.createElement('div');
                    caja.id = 'caja-scroll-tabla';
                    caja.style.maxHeight = "55vh"; 
                    caja.style.overflowY = "auto"; 
                    // ❌ Adiós a la línea gris fea que estaba aquí
                    
                    tabla.parentNode.insertBefore(caja, tabla);
                    caja.appendChild(tabla);
                }
                
                // 2. Deslizamos suavemente SOLO nuestra nueva caja
                let miCaja = document.getElementById('caja-scroll-tabla');
                if (miCaja) {
                    miCaja.scrollTo({
                        top: miCaja.scrollHeight,
                        behavior: 'smooth'
                    });
                }
            }
        }, 50);
};
// 🗑️ Función para borrar un artículo del carrito y auditarlo
window.borrarArticuloVenta = function(index) {
    let articulo = carV[index];
    if (!articulo) return;

    let cajero = (typeof usuarioActual !== 'undefined' && usuarioActual) ? usuarioActual : 'Cajero';
    let sucursal = (typeof sucursalActual !== 'undefined' && sucursalActual) ? sucursalActual : 'General';
    let horaExacta = new Date().toLocaleTimeString('es-MX', { 
        hour12: true, 
        hour: '2-digit', 
        minute: '2-digit', 
        second: '2-digit' 
    });
    let fechaHoy = (typeof getFechaLocal === 'function') ? getFechaLocal() : new Date().toISOString().split('T')[0];

    // 🚨 REGISTRO INMEDIATO: Se sube a la nube en el milisegundo que tocan la X
    if (typeof pb !== 'undefined') {
        pb.collection('auditoria_borrados').create({
            fecha: fechaHoy,
            hora: horaExacta,
            cajero: cajero,
            sucursal: sucursal,
            producto: articulo.nom || 'Sin nombre',
            codigo: articulo.cod || '',
            cantidad: articulo.can || 1,
            detalle: `Eliminó ${articulo.can}x ${articulo.nom}`
        }).catch(err => console.warn("Error enviando alerta a PocketBase:", err));
    }

    // Ejecutamos el borrado normal del carrito
    carV.splice(index, 1);

    // 👇 AQUÍ AGREGAMOS LA CONDICIÓN 👇
    // Si el carrito se quedó completamente vacío tras borrar este artículo, reseteamos la memoria de la pausa
    if (carV.length === 0) {
        window.historialVentaActual = [];
        // window.idVentaPausadaActual = null;
        nombreVentaActual = "";
    }
    // 👆 FIN DE LA CONDICIÓN 👆
    
    // Acomodamos la vista y el escáner
    if (typeof focusVentaIndex !== 'undefined') {
        focusVentaIndex = Math.min(focusVentaIndex, carV.length - 1);
    }
    window.renderV();
    setTimeout(() => {
        let inputEscaner = document.getElementById('v_cod');
        if(inputEscaner) inputEscaner.focus();
    }, 100);
};


function calcCambio() { 
    let r = parseFloat(document.getElementById('m_recibido').value) || 0; 
    let cambioVirtual = Math.max(0, r - restanteCobro);
    document.getElementById('m_cambio').innerText = "Cambio: $" + cambioVirtual.toFixed(2); 
}

// Cobro y Pagos Mixtos
let pagosCobro = []; let restanteCobro = 0;

// 1. NUEVA FUNCIÓN PARA MOSTRAR LOS BOTONES DE LAS TERMINALES
window.checkMetodoCobro = function() {
    let met = document.getElementById('m_metodo').value;
    
    // Ocultar o mostrar div de cliente de crédito
    let divCli = document.getElementById('div_cobro_cliente');
    if (divCli) divCli.style.display = (met === 'Crédito') ? 'block' : 'none';
    
    // Elementos de la interfaz
    let btnNormal = document.getElementById('btn_cobro_normal');
    let divTerminales = document.getElementById('div_botones_terminal');
    let btnMP = document.getElementById('btn_term_mp');
    let btnGN = document.getElementById('btn_term_gn');
    
    if (btnNormal && divTerminales) {
        if (met === 'Tarjeta') {
            btnNormal.style.display = 'none';
            divTerminales.style.display = 'flex';
            
            // 🌟 LEER CONFIGURACIÓN DE AJUSTES EN TIEMPO REAL
            let sucursal = typeof sucursalActual !== 'undefined' ? sucursalActual : "Matriz";
            let configMP = JSON.parse(localStorage.getItem("mp_config_" + sucursal) || "{}");
            let configGN = JSON.parse(localStorage.getItem("gn_config_" + sucursal) || "{}");
            
            // Mostrar los botones solo si la terminal está activada en ajustes
            if (btnMP) btnMP.style.display = configMP.activo ? 'block' : 'none';
            if (btnGN) btnGN.style.display = configGN.activo ? 'block' : 'none';
            
        } else {
            // Regresar al estado normal si no es tarjeta
            btnNormal.style.display = 'block';
            divTerminales.style.display = 'none';
        }
    }
    
    if (typeof calcCambio === 'function') calcCambio(); 
};

// 2. FUNCIÓN DE COBRO ACTUALIZADA CON MERCADO PAGO Y GETNET
window.agregarPagoVenta = async function(terminalSeleccionada = null) { 
    try {
        // 🚨 1. SI LA CUENTA YA ESTÁ EN $0.00, FINALIZAMOS LA VENTA DE INMEDIATO
        if (typeof restanteCobro !== 'undefined' && restanteCobro <= 0.001) {
            let elCambio = document.getElementById('m_cambio');
            let cambioCalc = elCambio ? (parseFloat(elCambio.innerText.replace('$', '')) || 0) : 0;
            
            if (typeof window.confirmarVenta === 'function') {
                window.confirmarVenta(cambioCalc);
            }
            return;
        }

        let metSelect = document.getElementById('m_metodo');
        let met = metSelect ? metSelect.value : 'Efectivo';
        let r = parseFloat(document.getElementById('m_recibido').value) || 0;
        if (r <= 0) return alert("⚠️ Ingresa un monto válido.");

        let term = terminalSeleccionada ? String(terminalSeleccionada).trim() : null;

        if (met === 'Tarjeta' && !term) {
            return alert("👆 Por favor, elige a qué terminal enviar el cobro haciendo clic en uno de los botones (M. PAGO, GETNET o MANUAL).");
        }

        let telClienteSeleccionado = null;
        if (met.includes('Crédit') || met.includes('Credit') || met.includes('Fiado')) { 
            telClienteSeleccionado = document.getElementById('m_cliente_select') ? document.getElementById('m_cliente_select').value : null; 
            if (!telClienteSeleccionado) return alert("❌ Selecciona a un cliente para poder fiarle."); 
        }

        let pagoAplicado = Math.min(r, Math.round(restanteCobro * 100) / 100); 
        let cambio = Math.max(0, r - pagoAplicado); 
        let metodoEtiqueta = met;

        // 2. PROCESAMIENTO DE TERMINALES
        if (met === 'Tarjeta' && term) {
            let cobroExitoso = false;
            let errorMensaje = "";
            let esManual = (term.toUpperCase().includes('MANUAL'));

            if (esManual) {
                cobroExitoso = true;
            } else if (term === 'Mercado Pago') {
                try {
                    if (typeof enviarCobroTerminal === 'function') {
                        cobroExitoso = await enviarCobroTerminal(pagoAplicado);
                    }
                } catch (e) {
                    errorMensaje = e.message || "UNAUTHORIZED / Error de conexión";
                    cobroExitoso = false;
                }
            } else if (term === 'Getnet') {
                try {
                    if (typeof enviarCobroGetnet === 'function') {
                        cobroExitoso = await enviarCobroGetnet(pagoAplicado);
                    }
                } catch (e) {
                    errorMensaje = e.message || "UNAUTHORIZED / Error de conexión";
                    cobroExitoso = false;
                }
            }

            // Si la terminal falla, preguntamos si se realizó el cobro físico
            if (!cobroExitoso && !esManual) {
                let msjPregunta = `⚠️ No se pudo conectar con la terminal (${term}).\n` +
                                  (errorMensaje ? `Detalle: ${errorMensaje}\n\n` : "\n") +
                                  `¿Se realizó el pago manualmente en la maquinita física y deseas registrar este pago para continuar?`;
                
                let aceptarManual = confirm(msjPregunta);

                if (!aceptarManual) {
                    return; // Si da clic en Cancelar, detiene la operación
                }

                metodoEtiqueta = 'Tarjeta';
            } else {
                metodoEtiqueta = esManual ? 'Tarjeta' : term;
            }
        }

        // 3. REGISTRAR PAGO EN MEMORIA
        if (typeof pagosCobro === 'undefined') window.pagosCobro = [];
        
        pagosCobro.push({ 
            metodo: metodoEtiqueta, 
            montoAplicado: Number(pagoAplicado.toFixed(2)), 
            montoEntregado: Number(r.toFixed(2)), 
            cliente_tel: telClienteSeleccionado || "" 
        });

        restanteCobro = Math.max(0, restanteCobro - pagoAplicado);
        if (typeof renderPagosCobro === "function") renderPagosCobro();

        // 4. SI TRAS ESTE PAGO EL RESTANTE LLEGA A $0.00, DISPARAR CONFIRMACIÓN
        if (restanteCobro < 0.01) { 
            if (typeof window.confirmarVenta === 'function') {
                window.confirmarVenta(cambio);
            }
        } else {
            let elRecibido = document.getElementById('m_recibido');
            if (elRecibido) {
                elRecibido.value = restanteCobro.toFixed(2);
                elRecibido.select();
            }
            if (typeof calcCambio === 'function') calcCambio();
        }
    } catch (err) { 
        alert("Error al procesar el pago: " + err.message); 
    }
};
function renderPagosCobro() {
    document.getElementById('m_restante_div').innerText = "Falta: $" + Math.max(0, restanteCobro).toFixed(2);
    let html = pagosCobro.map((p, i) => `
        <div style="display:flex; justify-content:space-between; font-size:13px; color:#333; padding:5px; background:#f1f1f1; margin-bottom:3px; border-radius:5px;">
            <span><b>${p.metodo}</b> ${p.cliente_tel ? '(Fiado)' : ''}</span>
            <span>$${p.montoAplicado.toFixed(2)} <button onclick="quitarPagoVenta(${i})" style="background:var(--danger); color:white; border:none; border-radius:3px; cursor:pointer; padding:2px 5px; margin-left:5px;">✕</button></span>
        </div>
    `).join('');
    document.getElementById('m_lista_pagos').innerHTML = html;
}

function quitarPagoVenta(index) {
    pagosCobro.splice(index, 1);
    let total = parseFloat(document.getElementById('v_total').innerText);
    let pagado = pagosCobro.reduce((sum, p) => sum + p.montoAplicado, 0);
    restanteCobro = total - pagado;
    document.getElementById('m_recibido').value = restanteCobro.toFixed(2);
    renderPagosCobro(); calcCambio();
}

function abrirCobro() { 
    if(carV.length === 0) return; 
    // 🎯 DOBLE SEGURO: Forzamos la carga de clientes al centavo justo antes de abrir la ventana
    if (typeof actualizarSelectClientesCobro === 'function') {
        actualizarSelectClientesCobro();
    }

    let total = parseFloat(document.getElementById('v_total').innerText);
    pagosCobro = []; restanteCobro = total;
    document.getElementById('m_total').innerText = "$" + total.toFixed(2); 
    document.getElementById('m_metodo').value = "Efectivo"; 
    checkMetodoCobro(); 
    document.getElementById('m_recibido').value = restanteCobro.toFixed(2); 
    document.getElementById('m_lista_pagos').innerHTML = '';
    renderPagosCobro(); calcCambio();
    document.getElementById('modalCobro').style.display = 'block'; 
    setTimeout(() => document.getElementById('m_recibido').select(), 100); 
}

// ==========================================
// 🚀 CONSOLIDADOR AUTOMÁTICO DE RESÚMENES DIARIOS
// ==========================================
// ==========================================
// 🚀 CONSOLIDADOR AUTOMÁTICO DE RESÚMENES DIARIOS (CON AUTO-REPARACIÓN)
// ==========================================
window.ejecutarConsolidadorFantasma = async function() {
    console.log("👻 Despertando Consolidador Fantasma...");

    if (typeof pb === 'undefined') return;

    let negocio_id = (window.usuarioActual && window.usuarioActual.negocio_id) ||
                     (pb.authStore && pb.authStore.model && pb.authStore.model.negocio_id) ||
                     (pb.authStore && pb.authStore.record && pb.authStore.record.negocio_id) ||
                     window.negocio_id ||
                     window.negocioId ||
                     localStorage.getItem('negocio_id') ||
                     localStorage.getItem('pos_negocio_id');

    if (!negocio_id) return;

    // Unir ventas locales + ventas descargadas de la nube sin duplicados
    let mapaTodas = {};
    (window.ventas || (typeof ventas !== 'undefined' ? ventas : [])).forEach(v => { if (v && v.id) mapaTodas[v.id] = v; });
    (window.ventasHistoricasTemporales || []).forEach(v => { if (v && v.id) mapaTodas[v.id] = v; });
    let listaVentas = Object.values(mapaTodas);

    // 🛡️ ESCUDO ANTI-CORTE: Si solo tenemos el paquete inicial de 3,000 ventas,
    // ignoramos la fecha más antigua porque casi seguro quedó cortada a la mitad.
    let hayDescargaNube = (window.ventasHistoricasTemporales && window.ventasHistoricasTemporales.length > 0);
    let fechasValidas = listaVentas.map(v => v.fecha).filter(Boolean).sort();
    let fechaCorteMinima = (!hayDescargaNube && fechasValidas.length > 0) ? fechasValidas[0] : null;

    let hoy = (typeof getFechaLocal === 'function') ? getFechaLocal() : new Date().toISOString().split('T')[0];
    let resumenesPendientes = {};

    listaVentas.forEach(v => {
        if (!v) return;
        let vFecha = v.fecha || hoy;
        if (vFecha === hoy || v.anulada) return;
        if (fechaCorteMinima && vFecha === fechaCorteMinima) return; // Saltar día cortado

        let vSuc = String(v.sucursal || "Matriz").replace(/📍/g, '').trim();
        let vCaj = String(v.cajero || "Admin").trim();
        let docId = `${vFecha}_${vSuc}_${vCaj}`;

        if (!resumenesPendientes[docId]) {
            resumenesPendientes[docId] = {
                fecha: vFecha, sucursal: vSuc, cajero: vCaj,
                total_ventas: 0, ganancia: 0, efectivo: 0, tarjeta: 0,
                transferencia: 0, credito: 0, num_tickets: 0, top_productos: {}
            };
        }

        let res = resumenesPendientes[docId];
        let tVentaTicket = parseFloat(v.total) || 0;
        let esAbono = (v.metodo || '').toLowerCase().includes('abono');

        if (!esAbono) {
            res.num_tickets++;
            res.total_ventas += tVentaTicket;
        }

        if (v.pagos && Array.isArray(v.pagos) && v.pagos.length > 0) {
            v.pagos.forEach(p => {
                let m = parseFloat(p.montoAplicado) || 0;
                let met = String(p.metodo || "").toLowerCase();
                if (met.includes('efectivo')) res.efectivo += m;
                else if (met.includes('tarjeta')) res.tarjeta += m;
                else if (met.includes('transferencia')) res.transferencia += m;
                else if (met.includes('crédito') || met.includes('credito')) res.credito += m;
            });
        } else {
            let metStr = String(v.metodo || "").toLowerCase();
            if (metStr.includes('efectivo')) res.efectivo += tVentaTicket;
            else if (metStr.includes('tarjeta')) res.tarjeta += tVentaTicket;
            else if (metStr.includes('transferencia')) res.transferencia += tVentaTicket;
            else if (metStr.includes('crédito') || metStr.includes('credito')) res.credito += tVentaTicket;
        }

        let utilTicket = 0;
        let listaItems = v.detalles || (Array.isArray(v.items) ? v.items : []);
        if (listaItems.length > 0 && !esAbono) {
            listaItems.forEach(d => {
                let cantItem = parseFloat(d.can) || 0;
                if (cantItem > 0) {
                    let costoU = parseFloat(d.costo) || parseFloat(d.cos) || 0;
                    if (costoU === 0 && typeof inv !== 'undefined' && inv[d.cod]) {
                        let cBase = parseFloat(inv[d.cod].cos_promedio !== undefined ? inv[d.cod].cos_promedio : inv[d.cod].cos) || 0;
                        let ivaP = parseFloat(inv[d.cod].iva) || 0;
                        costoU = cBase * (1 + (ivaP / 100));
                    }
                    let subt = parseFloat(d.subtotal) || 0;
                    if (subt === 0) {
                        let pv = parseFloat(d.pv) || (typeof inv !== 'undefined' && inv[d.cod] ? parseFloat(inv[d.cod].pv) : 0) || 0;
                        subt = cantItem * pv;
                    }
                    let gananciaArticulo = subt - (costoU * cantItem);
                    utilTicket += gananciaArticulo;

                    if (!res.top_productos[d.cod]) {
                        res.top_productos[d.cod] = { nombre: d.nom || 'Desc', cantidad: 0, total: 0, ganancia: 0 };
                    }
                    res.top_productos[d.cod].cantidad += cantItem;
                    res.top_productos[d.cod].total += subt;
                    res.top_productos[d.cod].ganancia += gananciaArticulo;
                }
            });
        }
        res.ganancia += utilTicket;
    });

    let docsGenerados = Object.keys(resumenesPendientes);
    if (docsGenerados.length === 0) return;

    try {
        let yaSubidos = await pb.collection('resumenes_diarios').getFullList({
            filter: `negocio_id = '${negocio_id}'`,
            requestKey: null
        });
        let mapaSubidos = {};
        yaSubidos.forEach(r => mapaSubidos[r.doc_id] = r);

        for (let docId of docsGenerados) {
            let datosDoc = resumenesPendientes[docId];
            let payload = {
                doc_id: docId,
                negocio_id: negocio_id,
                data: {
                    fecha: datosDoc.fecha,
                    sucursal: datosDoc.sucursal,
                    cajero: datosDoc.cajero,
                    total_ventas: datosDoc.total_ventas,
                    ganancia: datosDoc.ganancia,
                    efectivo: datosDoc.efectivo,
                    tarjeta: datosDoc.tarjeta,
                    transferencia: datosDoc.transferencia,
                    credito: datosDoc.credito,
                    num_tickets: datosDoc.num_tickets,
                    top_productos: datosDoc.top_productos
                }
            };

            if (!mapaSubidos[docId]) {
                await pb.collection('resumenes_diarios').create(payload, { requestKey: null });
                console.log(`☁️ Resumen creado: ${docId}`);
            } else {
                // 🔄 Auto-reparación: Si ahora tenemos más tickets para ese turno que los guardados, actualizar
                let regPrevio = mapaSubidos[docId];
                let dPrev = typeof regPrevio.data === 'string' ? JSON.parse(regPrevio.data) : regPrevio.data;
                if (datosDoc.num_tickets > (dPrev?.num_tickets || 0)) {
                    await pb.collection('resumenes_diarios').update(regPrevio.id, payload, { requestKey: null });
                    console.log(`🔄 Resumen reparado con día completo: ${docId} (${datosDoc.num_tickets} tickets)`);
                }
            }
        }
        
    } catch (e) {
        console.warn("⚠️ Error en el consolidador fantasma:", e);
    }
    

    // Siempre corre al final en segundo plano, aunque no haya resúmenes de ventas nuevos
    if (typeof window.ejecutarConsolidadorKardex === 'function') {
        window.ejecutarConsolidadorKardex(7).catch(() => {});
    }
};
// =========================================================================
// 📦 LECTOR UNIVERSAL DE STOCK MULTI-SUCURSAL
// =========================================================================
function obtenerStockRealSucursal(prod, suc) {
    if (!prod) return 0;
    let s = String(suc || (typeof sucursalActual !== 'undefined' ? sucursalActual : 'Matriz')).replace(/📍/g, '').trim();

    // 1. Búsqueda en mapas anidados de sucursales
    if (prod.sucursales && typeof prod.sucursales === 'object') {
        let val = prod.sucursales[s];
        if (val !== undefined) return typeof val === 'object' ? (parseFloat(val.can || val.stock || 0)) : (parseFloat(val) || 0);
    }
    if (prod.stock_sucursales && typeof prod.stock_sucursales === 'object') {
        let val = prod.stock_sucursales[s];
        if (val !== undefined) return parseFloat(val) || 0;
    }
    if (prod.existencias && typeof prod.existencias === 'object') {
        let val = prod.existencias[s];
        if (val !== undefined) return parseFloat(val) || 0;
    }
    if (prod.stock && typeof prod.stock === 'object') {
        let val = prod.stock[s];
        if (val !== undefined) return parseFloat(val) || 0;
    }

    // 2. Búsqueda por llaves compuestas dinámicas
    if (prod['can_' + s] !== undefined) return parseFloat(prod['can_' + s]) || 0;
    if (prod['stock_' + s] !== undefined) return parseFloat(prod['stock_' + s]) || 0;

    // 3. Fallback a stock general plano
    if (prod.can !== undefined) return parseFloat(prod.can) || 0;
    if (prod.stock !== undefined && typeof prod.stock !== 'object') return parseFloat(prod.stock) || 0;
    if (prod.existencia !== undefined) return parseFloat(prod.existencia) || 0;

    return 0;
}

window.guardarSesionCajaLocal = function(sesion) {
    try {
        if (!sesion || !sesion.id) return;
        const payload = {
            id: sesion.id,
            doc_id: sesion.doc_id || sesion.id,
            cajero: sesion.cajero || '',
            sucursal: sesion.sucursal || '',
            estado: sesion.estado || 'abierta',
            fecha: sesion.fecha || sesion.fecha_apertura || '',
            hora_apertura: sesion.hora_apertura || '',
            monto_inicial: parseFloat(sesion.monto_inicial ?? sesion.fondo_inicial ?? 0) || 0,
            updatedAt: Date.now()
        };
        localStorage.setItem('pos_sesion_caja_activa_v1', JSON.stringify(payload));
        if (payload.cajero) {
            const keyUsr = `pos_sesion_caja_${String(payload.cajero).trim().toLowerCase()}_${String(payload.sucursal || '').trim().toLowerCase()}`;
            localStorage.setItem(keyUsr, JSON.stringify(payload));
        }
    } catch (_) {}
};

//Complemento Caja Abierta sin internet
window.hidratarSesionCajaLocal = function(usr, suc) {
    const cajeroObj = String(usr || '').trim().toLowerCase();
    const sucObj = String(suc || '').trim().toLowerCase();
    if (!cajeroObj) return null;

    const candidatos = [];
    const leerClave = (clave) => {
        try {
            const raw = localStorage.getItem(clave);
            if (!raw) return;
            const obj = JSON.parse(raw);
            if (obj && typeof obj === 'object') candidatos.push(obj);
        } catch (_) {}
    };

    leerClave(`pos_sesion_caja_${cajeroObj}_${sucObj}`);
    leerClave('pos_sesion_caja_activa_v1');
    if (window.sesionCorteEnCurso && typeof window.sesionCorteEnCurso === 'object') {
        candidatos.push(window.sesionCorteEnCurso);
    }

    for (const s of candidatos) {
        const cajeroS = String(s.cajero || '').trim().toLowerCase();
        const sucS = String(s.sucursal || '').trim().toLowerCase();
        const estadoS = String(s.estado || '').trim().toLowerCase();
        const cerrada = Boolean(s.cerrada || s.fecha_cierre);

        if (
            s.id &&
            !cerrada &&
            estadoS === 'abierta' &&
            cajeroS === cajeroObj &&
            (!sucObj || !sucS || sucS === sucObj)
        ) {
            return s;
        }
    }
    return null;
};
// ====================================================================
// 🛒 CONFIRMAR VENTA (CON CANDADO ANTI-DUPLICADOS)
// ====================================================================
window.ventaEnProceso = false;

window.confirmarVenta = async function(cambioFinal = 0) {
    if (typeof carV === 'undefined' || !carV || carV.length === 0) {
        console.warn("🛒 Carrito vacío. Bloqueando venta.");
        return;
    }

    // 🔒 CANDADO DE TURNO POR CAJERO: Nadie vende sin su propia caja abierta
    const usrValidar = typeof usuarioActual !== 'undefined' ? usuarioActual : '';
    const sucValidar = typeof sucursalActual !== 'undefined' ? sucursalActual : '';

    let sesionValida = window.sesionCajaActual;
    const esValida = (s) => Boolean(
        s &&
        s.id &&
        s.estado === 'abierta' &&
        !s.cerrada &&
        !s.fecha_cierre &&
        String(s.cajero || '').trim() === String(usrValidar || '').trim() &&
        (!sucValidar || !s.sucursal || String(s.sucursal).trim() === String(sucValidar).trim())
    );

    if (!esValida(sesionValida) && typeof window.hidratarSesionCajaLocal === 'function') {
        const recuperada = window.hidratarSesionCajaLocal(usrValidar, sucValidar);
        if (esValida(recuperada)) {
            window.sesionCajaActual = recuperada;
            sesionValida = recuperada;
        }
    }

    if (!esValida(sesionValida)) {
        alert(`⚠️ ${usrValidar || 'Cajero'}, no tienes una caja abierta a tu nombre.\n\nDebes iniciar tu turno antes de registrar ventas.`);
        const modalCobro = document.getElementById('modalCobro');
        if (modalCobro) modalCobro.style.display = 'none';
        if (typeof abrirMontoInicialCaja === 'function') abrirMontoInicialCaja();
        return;
    }

    if (typeof window.guardarSesionCajaLocal === 'function') {
        window.guardarSesionCajaLocal(sesionValida);
    }

    const tiempoActual = Date.now();
    if (window.ventaEnProceso || (window.ultimoEnterVenta && (tiempoActual - window.ultimoEnterVenta) < 600)) {
        return;
    }

    let elTot = document.getElementById('v_total');
    let tot = elTot ? parseFloat(elTot.innerText) : 0;
    if (tot <= 0 || isNaN(tot)) return;

    window.ventaEnProceso = true;
    const btnCobro = document.getElementById('btn_cobro_normal');
    const txtBtnPrevio = btnCobro ? btnCobro.innerText : '';
    if (btnCobro) {
        btnCobro.disabled = true;
        btnCobro.innerText = '⏳ PROCESANDO...';
    }

    try {
        const elRecibido = document.getElementById('m_recibido');
        const valRecibido = elRecibido ? parseFloat(elRecibido.value) : 0;

        const pagosActuales = typeof pagosCobro !== 'undefined' ? pagosCobro : (window.pagosCobro || []);
        const copiaPagos = JSON.parse(JSON.stringify(pagosActuales));
        let sumaEntregada = 0;
        let nombresClientes = [];
        const suc = typeof sucursalActual !== 'undefined' ? sucursalActual : '';
        const usr = typeof usuarioActual !== 'undefined' ? usuarioActual : '';
        const idVentaNueva = Date.now() + "_" + suc + "_" + String(Math.floor(Math.random() * 1000000));
        const miNegocioId = (typeof pb !== 'undefined' && pb.authStore && pb.authStore.model && pb.authStore.model.negocio_id)
            ? pb.authStore.model.negocio_id
            : localStorage.getItem('pos_negocio_id_saas');

        const hoy = (typeof getFechaLocal === 'function') ? getFechaLocal() : new Date().toISOString().split('T')[0];
        const horaVenta = new Date().toLocaleTimeString();
        const creditosParaSincronizar = [];

        // 1️⃣ VALIDACIÓN DE PAGOS Y CRÉDITOS EN RAM
        if (Array.isArray(pagosActuales) && pagosActuales.length > 0) {
            for (let p of pagosActuales) {
                sumaEntregada += (parseFloat(p.montoEntregado) || parseFloat(p.montoAplicado) || 0);
                let metodoLimpio = p.metodo ? p.metodo.trim().toLowerCase() : '';

                if (metodoLimpio === 'crédito' || metodoLimpio === 'credito') {
                    let telCliente = p.cliente_tel || (typeof window.telVentaActual !== 'undefined' ? window.telVentaActual : null);
                    if (!telCliente || !clientes[telCliente]) {
                        let nombrePantalla = typeof window.nombreVentaActual !== 'undefined' ? window.nombreVentaActual : '';
                        let clienteRescatado = Object.values(clientes).find(cl => cl.nom === nombrePantalla);
                        if (clienteRescatado) {
                            telCliente = clienteRescatado.tel || clienteRescatado.id;
                        } else {
                            alert("⚠️ Selecciona un cliente de la lista.");
                            return;
                        }
                    }

                    let c = clientes[telCliente];
                    let montoDeuda = parseFloat(p.montoAplicado) || 0;

                    if ((c.saldo + montoDeuda) > (c.limite || 0) && (c.limite || 0) > 0) {
                        if (!confirm(`⚠️ El cliente ${c.nom} superará su límite. ¿Autorizar?`)) return;
                    }

                    c.saldo = parseFloat(((parseFloat(c.saldo) || 0) + montoDeuda).toFixed(2));
                    if (suc) c.sucursal_ultima_compra = suc;
                    if (!c.historial) c.historial = [];

                    let nuevoHistorialCargo = {
                        detalle: "Ticket #" + idVentaNueva,
                        fecha: hoy,
                        hora: horaVenta,
                        id_venta: idVentaNueva,
                        monto: montoDeuda,
                        tipo: "Cargo"
                    };
                    c.historial.push(nuevoHistorialCargo);
                    creditosParaSincronizar.push({ telCliente, montoDeuda, nuevoHistorialCargo, refCliente: c });
                    nombresClientes.push(c.nom);
                }
            }
        }

        window.ultimoEnterVenta = Date.now();

        let totalPagado = Math.max(sumaEntregada, valRecibido, (tot + (parseFloat(cambioFinal) || 0)));
        if (totalPagado < tot) totalPagado = tot + (parseFloat(cambioFinal) || 0);
        let cambioReal = totalPagado - tot;
        if (cambioReal < 0) cambioReal = 0;

        const clienteGlobal = (typeof window.nombreVentaActual !== 'undefined' && window.nombreVentaActual !== "")
            ? window.nombreVentaActual
            : "Público General";
        const nomClienteTicket = nombresClientes.length > 0 ? nombresClientes.join(', ') : clienteGlobal;
        const metodosStr = (copiaPagos.length > 0) ? copiaPagos.map(p => p.metodo).join(' + ') : 'Efectivo';
        const esOfflineVenta = !navigator.onLine;

        let itemsTicketHtml = '';
        let detallesParaGuardar = [];
        let promosParaActualizar = {};
        const productosModificadosMap = new Map();
        const descuentosAcumuladosNube = new Map();
        const loteKardexLocal = [];
        const copiaCarrito = [...carV];

        // 2️⃣ PROCESAR CARRITO EN MEMORIA
        for (let x of copiaCarrito) {
            let pOriginal = inv[x.cod] || {};
            let codMaestro = x.maestro_cod || (pOriginal.grupo && inv[pOriginal.grupo] ? pOriginal.grupo : x.cod);
            let pMaestro = inv[codMaestro] || pOriginal;
            let cantVendida = parseFloat(x.can) || 1;
            let stockAntes = obtenerStockRealSucursal(pMaestro, suc);
            if (stockAntes === 0 && pOriginal) stockAntes = obtenerStockRealSucursal(pOriginal, suc);

            let itemsParaDescontar = [];
            if (pOriginal.tipo === 'kit' && pOriginal.comp) {
                pOriginal.comp.forEach(c => {
                    let compMaestro = (inv[c.cod] && inv[c.cod].grupo && inv[inv[c.cod].grupo]) ? inv[c.cod].grupo : c.cod;
                    itemsParaDescontar.push({ cod: String(compMaestro), can: (parseFloat(c.can) || 1) * cantVendida });
                });
            } else {
                itemsParaDescontar.push({ cod: String(codMaestro), can: cantVendida });
            }

            const ahoraMovMs = Date.now();
            const mesHoy = hoy.slice(0, 7);

            for (let itemA of itemsParaDescontar) {
                let pLoc = inv[itemA.cod];
                if (pLoc) {
                    if (!pLoc.stock || typeof pLoc.stock !== 'object') pLoc.stock = {};
                    pLoc.stock[suc] = parseFloat(((parseFloat(pLoc.stock[suc]) || 0) - itemA.can).toFixed(3));
                    if (pLoc.mes_registro !== mesHoy) {
                        pLoc.ventas_mes_anterior = parseFloat(pLoc.ventas_mes_actual) || 0;
                        pLoc.ventas_mes_actual = 0;
                        pLoc.mes_registro = mesHoy;
                    }
                    pLoc.ventas_mes_actual = (parseFloat(pLoc.ventas_mes_actual) || 0) + parseFloat(itemA.can);
                    pLoc.updatedAt = ahoraMovMs;
                    pLoc.sync_pendiente = true;

                    productosModificadosMap.set(String(itemA.cod), pLoc);
                }
                if (itemA.cod) {
                    descuentosAcumuladosNube.set(
                        String(itemA.cod),
                        (descuentosAcumuladosNube.get(String(itemA.cod)) || 0) + (parseFloat(itemA.can) || 0)
                    );
                }
            }

            let stockDespues = obtenerStockRealSucursal(pMaestro, suc);
            if (stockDespues === stockAntes && pOriginal.tipo !== 'kit') {
                stockDespues = parseFloat((stockAntes - cantVendida).toFixed(3));
            }

            let minM = parseFloat(pMaestro.md) || 10;
            let minM2 = parseFloat(pMaestro.md2) || 0;
            let precioVentaNormal = parseFloat(pMaestro.pv) || 0;
            if (pMaestro.pre_sucursales && pMaestro.pre_sucursales[suc] !== undefined) {
                precioVentaNormal = parseFloat(pMaestro.pre_sucursales[suc]);
            }

            let precioMayoreo1 = parseFloat(pMaestro.pm) || precioVentaNormal;
            let precioMayoreo2 = parseFloat(pMaestro.pm2) || precioMayoreo1;
            let subtotalNormal = cantVendida * precioVentaNormal;
            let s = subtotalNormal;

            if (x.subtotalCalculado !== undefined) {
                s = parseFloat(x.subtotalCalculado);
            } else if (typeof forceWholesale !== 'undefined' && forceWholesale) {
                if (minM2 > 0 && cantVendida >= minM2) s = cantVendida * precioMayoreo2;
                else if (cantVendida >= minM) s = cantVendida * precioMayoreo1;
            }

            if (x.esGranelMontoExacto !== undefined) s = parseFloat(x.esGranelMontoExacto);
            else if (x.precioManual !== undefined) s = cantVendida * x.precioManual;

            let promoActiva = null;
            if (typeof promociones !== 'undefined' && Array.isArray(promociones)) {
                promoActiva = promociones.find(pr =>
                    pr && (pr.cod === x.cod || pr.cod === codMaestro) &&
                    (!pr.sucursal || pr.sucursal === 'Todas' || pr.sucursal === suc) &&
                    pr.fecha_ini <= hoy && (!pr.fecha_fin || pr.fecha_fin >= hoy) &&
                    (pr.limite === 0 || (pr.usadas || 0) < pr.limite)
                );
            }

            if (promoActiva) {
                let cantidadUsada = 0;
                if (promoActiva.tipo === 'desc') {
                    let cantA = cantVendida;
                    if ((promoActiva.limite || 0) > 0) {
                        let disp = promoActiva.limite - (promoActiva.usadas || 0);
                        if (cantA > disp) cantA = disp;
                    }
                    cantidadUsada = cantA;
                } else if (promoActiva.tipo === 'nxm') {
                    let nVal = promoActiva.n || 1;
                    cantidadUsada = Math.floor(cantVendida / nVal);
                }

                if (cantidadUsada > 0) {
                    let idPromoUnico = promoActiva.doc_id || promoActiva.id || promoActiva.cod;
                    if (!promosParaActualizar[idPromoUnico]) {
                        promosParaActualizar[idPromoUnico] = { promo: promoActiva, usosNuevos: 0 };
                    }
                    promosParaActualizar[idPromoUnico].usosNuevos += cantidadUsada;
                    promoActiva.usadas = (promoActiva.usadas || 0) + cantidadUsada;
                }
            }

            let subCobrado = s;
            let printName = (x.nom || 'Producto').substring(0, 15);
            itemsTicketHtml += `<tr><td>${cantVendida}</td><td>${printName}</td><td style="text-align:right">$${subtotalNormal.toFixed(2)}</td></tr>`;

            let diferencia = subtotalNormal - subCobrado;
            if (diferencia > 0.01) {
                itemsTicketHtml += `<tr><td></td><td style="text-align:right;font-size:11px;color:#333;">↳ Precio Manual:</td><td style="text-align:right;font-size:11px;color:#333;">-$${diferencia.toFixed(2)}</td></tr>`;
            }

            let cosBase = parseFloat(pMaestro.cos || pOriginal.cos || pMaestro.pc || pOriginal.pc || 0);
            let ivaPct = parseFloat(pMaestro.iva || pOriginal.iva || 0);
            let costoUnitario = parseFloat((cosBase * (1 + ivaPct / 100)).toFixed(2));
            detallesParaGuardar.push({
                cod: x.cod,
                nom: x.nom || 'Producto',
                can: cantVendida,
                subtotal: subCobrado,
                pv: precioVentaNormal,
                costo: costoUnitario,
                dep: pOriginal.dep || "General"
            });

            const idKardexVenta = `${ahoraMovMs}_${Math.floor(Math.random() * 100000)}`;
            let regKardex = {
                id: idKardexVenta,
                doc_id: idKardexVenta,
                timestamp_ms: ahoraMovMs,
                fecha: hoy,
                hora: horaVenta,
                codigo: String(codMaestro),
                nombre: x.nom || 'Producto',
                tipo: 'VENTA',
                cantidad: -cantVendida,
                stock_antes: stockAntes,
                stock_despues: stockDespues,
                precio: parseFloat(subCobrado / cantVendida) || precioVentaNormal,
                costo: costoUnitario,
                sucursal: suc,
                cajero: usr,
                id_venta: idVentaNueva,
                calculado_local: esOfflineVenta,
                origen_calculado_local: esOfflineVenta,
                sync_pendiente: true
            };

            if (typeof window.preprocesarMovimientoKardex === 'function') {
                regKardex = window.preprocesarMovimientoKardex(regKardex) || regKardex;
            }

            if (Array.isArray(window.historialKardex)) window.historialKardex.unshift(regKardex);
            if (Array.isArray(window.kardex)) window.kardex.unshift(regKardex);
            loteKardexLocal.push(regKardex);
        }

        window.kardexIndexado = null;

        // 3️⃣ PINTAR TICKET Y CERRAR MODAL DE INMEDIATO
        const setTxt = (id, val) => { const el = document.getElementById(id); if (el) el.innerText = val; };
        setTxt('ticket_fecha', new Date().toLocaleString() + " - " + suc + "\nCliente: " + nomClienteTicket);
        const elItems = document.getElementById('ticket_items');
        if (elItems) elItems.innerHTML = itemsTicketHtml;
        setTxt('ticket_total', tot.toFixed(2));
        setTxt('ticket_metodo', metodosStr);
        setTxt('ticket_pagado', totalPagado.toFixed(2));
        setTxt('ticket_cambio', cambioReal.toFixed(2));
        setTxt('ticket_cajero', usr);

        let idSesionTurno = (window.sesionCajaActual && window.sesionCajaActual.id) ? window.sesionCajaActual.id : null;
let acumEfe = 0, acumTar = 0, acumTrans = 0, acumCred = 0;

if (copiaPagos.length > 0) {
    copiaPagos.forEach(p => {
        const m = parseFloat(p.montoAplicado ?? p.monto ?? 0) || 0;
        if (m <= 0) return;
        const met = String(p.metodo || '').toLowerCase();
        if (/tarj|tdc|tdd|debito|débito|clip|terminal/.test(met)) acumTar += m;
        else if (/transf|spei|deposito|depósito|banco/.test(met)) acumTrans += m;
        else if (/cr[eé]dito|fiado|cuenta/.test(met)) acumCred += m;
        else acumEfe += m;
    });
} else {
    const met = String(metodosStr || '').toLowerCase();
    if (/tarj|tdc|tdd|debito|débito|clip|terminal/.test(met)) acumTar = tot;
    else if (/transf|spei|deposito|depósito|banco/.test(met)) acumTrans = tot;
    else if (/cr[eé]dito|fiado|cuenta/.test(met)) acumCred = tot;
    else acumEfe = tot;
}

if (typeof window.actualizarAcumuladorSesion === 'function') {
    if (acumEfe > 0) await window.actualizarAcumuladorSesion('venta_efectivo', acumEfe);
    if (acumTar > 0) await window.actualizarAcumuladorSesion('venta_tarjeta', acumTar);
    if (acumTrans > 0) await window.actualizarAcumuladorSesion('venta_transferencia', acumTrans);
    if (acumCred > 0) await window.actualizarAcumuladorSesion('venta_credito', acumCred);
}

        const nuevaVenta = {
            id: idVentaNueva,
            doc_id: String(idVentaNueva),
            id_sesion_caja: idSesionTurno,
            fecha: hoy,
            hora: horaVenta,
            cajero: usr,
            sucursal: suc,
            total: tot,
            nom: nomClienteTicket,
            metodo: metodosStr,
            pagos: copiaPagos,
            recibido: totalPagado,
            cambio: cambioReal,
            items: copiaCarrito.map(x => x.nom || '').join(','),
            detalles: detallesParaGuardar,
            anulada: false,
            updatedAt: Date.now(),
            sync_pendiente: true
        };

        window.ventas = window.ventas || [];
        window.ventas.push(nuevaVenta);

        carV = [];
        nombreVentaActual = "";
        window.historialVentaActual = [];
        if (typeof forceWholesale !== 'undefined') forceWholesale = false;
        if (typeof pagosCobro !== 'undefined') pagosCobro.length = 0;
        window.pagosCobro = [];
        if (typeof restanteCobro !== 'undefined') restanteCobro = 0;
        window.restanteCobro = 0;

        const modalCobro = document.getElementById('modalCobro');
        if (modalCobro) modalCobro.style.display = 'none';
        const modalTicket = document.getElementById('modalTicket');
        if (modalTicket) modalTicket.style.display = 'block';

        setTimeout(() => {
            if (typeof window.renderV === "function") window.renderV();
            if (typeof window.renderClientes === "function") window.renderClientes();
        }, 30);

        // 4️⃣ ASEGURAR EN DISCO LOCAL (INDEXEDDB) EN UN SOLO LOTE RÁPIDO
        try {
            if (window.dbLocal) {
                const promesasDisco = [];
                if (dbLocal.ventas) promesasDisco.push(dbLocal.ventas.put(nuevaVenta).catch(() => {}));
                if (dbLocal.productos && productosModificadosMap.size > 0) {
                    promesasDisco.push(dbLocal.productos.bulkPut(Array.from(productosModificadosMap.values())).catch(() => {}));
                }
                if (dbLocal.kardex && loteKardexLocal.length > 0) {
                    promesasDisco.push(dbLocal.kardex.bulkPut(loteKardexLocal).catch(() => {}));
                }
                await Promise.race([
                    Promise.all(promesasDisco),
                    new Promise(res => setTimeout(res, 300))
                ]);
            }
        } catch (e) {
            console.warn("⚠️ Error guardando lote local:", e);
        }

        // 5️⃣ SUBIDA A POCKETBASE Y RESPALDO LOCALSTORAGE EN SEGUNDO PLANO
        setTimeout(async () => {
            const guardarRespaldoLS = () => {
                try { localStorage.setItem("pos_precision_v6", JSON.stringify(inv)); } catch (e) {}
                try {
                    if (creditosParaSincronizar.length > 0) {
                        localStorage.setItem("pos_clientes_v1", JSON.stringify(clientes));
                    }
                    if (Object.keys(promosParaActualizar).length > 0) {
                        localStorage.setItem("pos_promociones_v1", JSON.stringify(promociones));
                    }
                } catch (e) {}
            };
            if (typeof requestIdleCallback === 'function') requestIdleCallback(guardarRespaldoLS, { timeout: 2500 });
            else setTimeout(guardarRespaldoLS, 500);

            if (typeof pb === 'undefined' || !navigator.onLine) return;

            try {
                const { sync_pendiente, pb_record_id, ...ventaLimpia } = nuevaVenta;
                const respPB = await pb.collection("ventas").create({
                    negocio_id: miNegocioId,
                    doc_id: String(idVentaNueva),
                    data: ventaLimpia
                }, { requestKey: null });

                console.log("✅ Venta subida con éxito a PocketBase:", respPB.id);
                nuevaVenta.pb_record_id = respPB.id;
                nuevaVenta.sync_pendiente = false;
                if (window.dbLocal && dbLocal.ventas) await dbLocal.ventas.put(nuevaVenta).catch(() => {});
            } catch (errPB) {
                console.error("❌ ERROR EXACTO EN VENTA NUBE:", errPB && errPB.data ? errPB.data : errPB);
            }

            for (const cred of creditosParaSincronizar) {
                try {
                    let provNube = await pb.collection('clientes').getFirstListItem(`doc_id="${cred.telCliente}"`, { requestKey: null });
                    provNube.data.saldo = parseFloat(((parseFloat(provNube.data.saldo) || 0) + cred.montoDeuda).toFixed(2));
                    if (!Array.isArray(provNube.data.historial)) provNube.data.historial = [];
                    provNube.data.historial.push(cred.nuevoHistorialCargo);
                    await pb.collection('clientes').update(provNube.id, provNube, { requestKey: null });
                    cred.refCliente.saldo = provNube.data.saldo;
                    cred.refCliente.historial = provNube.data.historial;
                    try { localStorage.setItem("pos_clientes_v1", JSON.stringify(clientes)); } catch (e) {}
                } catch (e) {}
            }

            for (const regK of loteKardexLocal) {
                try {
                    const { sync_pendiente, _ts, _txt, _suc, ...kardexLimpio } = regK;
                    await pb.collection('kardex').create({
                        negocio_id: miNegocioId,
                        doc_id: regK.doc_id,
                        stock_antes: regK.stock_antes,
                        stock_despues: regK.stock_despues,
                        data: kardexLimpio
                    }, { requestKey: null });
                    regK.sync_pendiente = false;
                    if (window.dbLocal && dbLocal.kardex) await dbLocal.kardex.put(regK).catch(() => {});
                } catch (e) {
                    console.warn("⚠️ Kardex pendiente offline:", e);
                }
            }

            for (const [codItem, cantTotalDescontar] of descuentosAcumuladosNube.entries()) {
                try {
                    let pLoc = inv[codItem];
                    let pNube = null;

                    if (pLoc && pLoc.pb_id) {
                        pNube = await pb.collection('inventario').getOne(pLoc.pb_id, { requestKey: null }).catch(() => null);
                    }
                    if (!pNube) {
                        const codEsc = String(codItem).replace(/"/g, '\\"');
                        const filtroInv = miNegocioId
                            ? `negocio_id = "${miNegocioId}" && doc_id = "${codEsc}"`
                            : `doc_id = "${codEsc}"`;
                        pNube = await pb.collection('inventario').getFirstListItem(filtroInv, { requestKey: null }).catch(() => null);
                    }

                    if (pNube) {
                        if (!pNube.data) pNube.data = {};
                        if (!pNube.data.stock || typeof pNube.data.stock !== 'object') pNube.data.stock = {};

                        // 🔒 Candado idempotente: evita restar dos veces el mismo folio o si el Fantasma ya subió el stock descontado
                        const ultimosFolios = Array.isArray(pNube.data._ult_ventas) ? pNube.data._ult_ventas : [];
                        const yaDescontado = ultimosFolios.includes(String(idVentaNueva));

                        if (!yaDescontado) {
                            pNube.data.stock[suc] = parseFloat(((parseFloat(pNube.data.stock[suc]) || 0) - cantTotalDescontar).toFixed(3));
                            pNube.data._ult_ventas = [String(idVentaNueva), ...ultimosFolios].slice(0, 15);
                            pNube.data.updatedAt = Date.now();

                            let dataInvLimpia = typeof limpiarProductoParaNube === 'function'
                                ? limpiarProductoParaNube(pNube.data)
                                : pNube.data;
                            // Conservamos _ult_ventas aunque limpiarProductoParaNube filtre propiedades extra
                            dataInvLimpia._ult_ventas = pNube.data._ult_ventas;

                            await pb.collection('inventario').update(pNube.id, { data: dataInvLimpia }, { requestKey: null });
                        }

                        if (pLoc) {
                            pLoc.stock[suc] = pNube.data.stock[suc];
                            pLoc.pb_id = pNube.id;
                            pLoc.sync_pendiente = false;
                            if (window.dbLocal && dbLocal.productos) await dbLocal.productos.put(pLoc).catch(() => {});
                        }
                    } else if (pLoc) {
                        const { pb_id, sync_pendiente, ...restoLoc } = pLoc;
                        let dataCreacion = typeof limpiarProductoParaNube === 'function'
                            ? limpiarProductoParaNube(restoLoc)
                            : restoLoc;
                        dataCreacion._ult_ventas = [String(idVentaNueva)];
                        let creado = await pb.collection('inventario').create({
                            doc_id: String(codItem),
                            data: dataCreacion,
                            negocio_id: miNegocioId
                        }, { requestKey: null });
                        pLoc.pb_id = creado.id;
                        pLoc.sync_pendiente = false;
                        if (window.dbLocal && dbLocal.productos) await dbLocal.productos.put(pLoc).catch(() => {});
                    }
                } catch (e) {
                    console.warn("⚠️ Stock pendiente offline:", e);
                }
            }

            if (Object.keys(promosParaActualizar).length > 0) {
                try {
                    let filtroNegocio = miNegocioId ? `negocio_id="${miNegocioId}"` : "";
                    let todasLasPromos = await pb.collection('promociones').getFullList({
                        filter: filtroNegocio,
                        requestKey: null
                    });
                    for (const pTracking of Object.values(promosParaActualizar)) {
                        let pNube = todasLasPromos.find(p =>
                            (p.data && String(p.data.cod) === String(pTracking.promo.cod)) ||
                            String(p.doc_id) === String(pTracking.promo.cod)
                        );
                        if (pNube) {
                            if (!pNube.data) pNube.data = {};
                            pNube.data.usadas = (parseInt(pNube.data.usadas) || 0) + pTracking.usosNuevos;
                            await pb.collection('promociones').update(pNube.id, {
                                data: pNube.data,
                                negocio_id: miNegocioId
                            }, { requestKey: null });
                        }
                    }
                } catch (e) {
                    console.warn("⚠️ Falló actualización de promoción en nube:", e);
                }
            }
        }, 20);

    } catch (err) {
        console.error("Error en Venta:", err);
    } finally {
        if (typeof window.apagarMayoreo === 'function') window.apagarMayoreo();
        if (btnCobro) {
            btnCobro.disabled = false;
            btnCobro.innerText = txtBtnPrevio || 'AGREGAR PAGO (Enter)';
        }
        setTimeout(() => { window.ventaEnProceso = false; }, 350);
    }
};

// Granel
function obtenerPrecioGranelActual(cant) {
    let pMaestro = (tempGranel.grupo && inv[tempGranel.grupo]) ? inv[tempGranel.grupo] : tempGranel;
    let precioNormal = parseFloat(tempGranel.pv) || 0;
    let minM = parseFloat(pMaestro.md) || 10;
    let minM2 = parseFloat(pMaestro.md2) || 0;
    let precioM1 = parseFloat(pMaestro.pm) || precioNormal;
    let precioM2 = parseFloat(pMaestro.pm2) || precioM1;

    if (typeof forceWholesale !== 'undefined' && forceWholesale) {
        if (minM2 > 0 && cant >= minM2) return Math.min(precioNormal, precioM2);
        if (cant >= minM) return Math.min(precioNormal, precioM1);
    }
    return precioNormal;
}

function calcGranel(p) { 
    if (p) {
        let cant = parseFloat(document.getElementById('g_cant').value) || 0;
        let precioUnit = obtenerPrecioGranelActual(cant);
        document.getElementById('g_total_m').value = (cant * precioUnit).toFixed(2);
    } else {
        let dinero = parseFloat(document.getElementById('g_total_m').value) || 0;
        let precioBase = parseFloat(tempGranel.pv) || 1;
        let cantAprox = dinero / precioBase;
        let precioUnit = obtenerPrecioGranelActual(cantAprox) || 1;
        document.getElementById('g_cant').value = (dinero / precioUnit).toFixed(3);
    }
}

function confirmarGranel() { 
    let c = parseFloat(document.getElementById('g_cant').value); 
    
    if (c > 0) { 
        let nuevoItem = { 
            cod: tempGranel.cod, 
            nom: tempGranel.nom, 
            can: c, 
            tipo: 'granel'
        };

        // 🌟 Mantenemos la etiqueta de promoción para que el sistema la cuente
        if (tempGranel.promo_ref) {
            nuevoItem.promo_ref = tempGranel.promo_ref;
            nuevoItem.usos_promo = c;
        }

        carV.push(nuevoItem); 
        
        if (typeof window.renderV === 'function') window.renderV(); 
        else if (typeof renderV === 'function') renderV();
        
        cerrarModales(); 
    } 
}

function abrirGranel(c) { 
    tempGranel = {...inv[c], cod: c}; 
    let precioReal = parseFloat(tempGranel.pv) || 0;
    if (tempGranel.pre_sucursales && tempGranel.pre_sucursales[sucursalActual] !== undefined) precioReal = parseFloat(tempGranel.pre_sucursales[sucursalActual]);
    
    let hoy = typeof getFechaLocal === 'function' ? getFechaLocal() : new Date().toISOString().split('T')[0];
    
    if (typeof promociones !== 'undefined' && Array.isArray(promociones)) {
        let promoActiva = promociones.find(pr => pr && pr.cod === c && (!pr.sucursal || pr.sucursal === 'Todas' || pr.sucursal === sucursalActual) && pr.fecha_ini <= hoy && (!pr.fecha_fin || pr.fecha_fin >= hoy) && (pr.limite === 0 || (pr.usadas||0) < pr.limite));
        
        if (promoActiva && promoActiva.tipo === 'desc') {
            precioReal = precioReal - (precioReal * (parseFloat(promoActiva.desc) / 100));
            // 🌟 GUARDAMOS LA REFERENCIA DE LA PROMOCIÓN EN LA MEMORIA TEMPORAL
            tempGranel.promo_ref = promoActiva; 
        }
    }
    
    tempGranel.pv = precioReal; 
    document.getElementById('g_nom').innerText = tempGranel.nom; 
    document.getElementById('g_cant').value = "1"; 
    document.getElementById('g_total_m').value = precioReal.toFixed(2); 
    document.getElementById('modalGranel').style.display = 'block'; 
    
    let cajaKilos = document.getElementById('g_cant'); 
    let cajaDinero = document.getElementById('g_total_m'); 
    let buscadorPrincipal = document.getElementById('v_cod');
    
    cajaKilos.onkeydown = function(e) { if (e.key === 'ArrowDown') { e.preventDefault(); cajaDinero.focus(); cajaDinero.select(); } else if (e.key === 'Enter') { e.preventDefault(); confirmarGranel(); if(buscadorPrincipal){buscadorPrincipal.value=''; buscadorPrincipal.focus();} } else if (e.key === 'Escape') { e.preventDefault(); cerrarModales(); if(buscadorPrincipal){buscadorPrincipal.value=''; buscadorPrincipal.focus();} } };
    cajaDinero.onkeydown = function(e) { if (e.key === 'ArrowUp') { e.preventDefault(); cajaKilos.focus(); cajaKilos.select(); } else if (e.key === 'Enter') { e.preventDefault(); confirmarGranel(); if(buscadorPrincipal){buscadorPrincipal.value=''; buscadorPrincipal.focus();} } else if (e.key === 'Escape') { e.preventDefault(); cerrarModales(); if(buscadorPrincipal){buscadorPrincipal.value=''; buscadorPrincipal.focus();} } };
    
    setTimeout(() => { cajaKilos.focus(); cajaKilos.select(); }, 100); 
}

// Pausadas
// =========================================================
// 🛑 INICIO DEL BLOQUE MAESTRO DE VENTAS PAUSADAS
// =========================================================

// 🌟 GENERADOR DE IDs COMPATIBLES CON POCKETBASE (15 caracteres exactos)
function generarIdPB() {
    let chars = 'abcdefghijklmnopqrstuvwxyz0123456789';
    let id = '';
    for (let i = 0; i < 15; i++) id += chars[Math.floor(Math.random() * chars.length)];
    return id;
}

// =========================================================
// 🛡️ ESCUDO ANTI-DUPLICADOS DE PAUSADAS
// =========================================================
window.obtenerFirmaPausada = function(p) {
    if (!p) return "";
    let nom = String(p.nom || "").trim().toLowerCase();
    let suc = String(p.sucursal || "Matriz").replace(/📍/g, "").trim().toLowerCase();
    let tot = parseFloat(String(p.total || "0").replace(/[^0-9.-]/g, "")).toFixed(2);
    let its = (Array.isArray(p.items) ? p.items : [])
        .map(it => `${it.cod || it.id || it.nom}:${it.can || it.cant || it.cantidad || 1}`)
        .sort().join("|");
    return `${suc}::${nom}::${tot}::${its}`;
};

window.deduplicarPausadasLocal = function() {
    if (!Array.isArray(pausadas)) pausadas = [];
    let zombies = JSON.parse(localStorage.getItem('pos_zombies_pausadas') || '[]');
    let porId = new Map();
    let porFirma = new Map();

    for (let p of pausadas) {
        if (!p || !p.id || p.nom === "FANTASMA") continue;
        let idStr = String(p.id);
        if (zombies.includes(idStr)) continue;

        let f = window.obtenerFirmaPausada(p);
        if (porId.has(idStr)) continue;
        if (f && porFirma.has(f)) {
            // Si hay duplicado por contenido, conservar el que ya está en nube o el más reciente
            let prev = porFirma.get(f);
            if (!prev.en_nube && p.en_nube) {
                porId.delete(String(prev.id));
                porId.set(idStr, p);
                porFirma.set(f, p);
            }
            continue;
        }
        porId.set(idStr, p);
        if (f) porFirma.set(f, p);
    }

    pausadas = Array.from(porId.values());
    localStorage.setItem("pos_pausadas_v6", JSON.stringify(pausadas));
};

// =========================================================
// 1. PAUSAR VENTA (BLINDADO POR NOMBRE E ID)
// =========================================================
async function preguntarPausar() {
    if (!carV || carV.length === 0 || window._pausandoEnCurso) return;

    let n = prompt("Nombre venta pausada:", nombreVentaActual || "Cliente " + (pausadas.length + 1));
    if (!n) return;

    window._pausandoEnCurso = true;
    try {
        let cajeroActual = (typeof usuarioActual !== 'undefined' && usuarioActual) ? usuarioActual : 'Desconocido';
        let totalActual = document.getElementById('v_total') ? document.getElementById('v_total').innerText : '0.00';
        let horaPausa = new Date().toLocaleTimeString('es-MX', { hour12: true, hour: '2-digit', minute: '2-digit', second: '2-digit' });
        let sucActual = typeof sucursalActual !== 'undefined' ? sucursalActual : "Matriz";

        let itemsLimpios = carV.map(item => {
            let q = item.can || item.cant || item.cantidad || 1;
            return { ...item, can: q, cant: q, cantidad: q };
        });

       
           // 🔍 EL ESCUDO POR NOMBRE + SUCURSAL
let nombreBuscado = n.trim().toLowerCase();
let sucBuscada = String(sucActual).replace(/📍/g, '').trim().toLowerCase();

let existentePorNombre = (Array.isArray(pausadas) ? pausadas : []).find(p =>
    String(p.nom || "").trim().toLowerCase() === nombreBuscado &&
    String(p.sucursal || "Matriz").replace(/📍/g, '').trim().toLowerCase() === sucBuscada
);

let idUnico = window.idVentaPausadaActual
    ? String(window.idVentaPausadaActual)
    : (existentePorNombre ? String(existentePorNombre.id) : generarIdPB());

let nuevaPausada = {
    id: idUnico,
    doc_id: idUnico,
    nom: n.trim(),
    total: totalActual,
    items: itemsLimpios,
    sucursal: sucActual,
    ultima_pausa_hora: horaPausa,
    updatedAt: Date.now(), // 🕒 Hora exacta de la última modificación
    cajero_pauso: cajeroActual,
    caja_negra: [...(window.historialVentaActual || [])],
    sync_pendiente: !navigator.onLine,
    en_nube: existentePorNombre ? !!existentePorNombre.en_nube : false
};

        if (typeof registrarEventoVenta === 'function') {
            registrarEventoVenta("PAUSA", `Pausa por [${cajeroActual}]. Total: $${totalActual}. Nombre: "${n}"`);
        }

        // 2. Actualizar en memoria y disco local borrando rastros viejos
        if (!Array.isArray(pausadas)) pausadas = [];
        pausadas = pausadas.filter(p => String(p.id) !== idUnico && String(p.nom || "").trim().toLowerCase() !== nombreBuscado);
        pausadas.push(nuevaPausada);
        window.deduplicarPausadasLocal();

        if (window.dbLocal && dbLocal.pausadas) {
            await dbLocal.pausadas.put({ id: idUnico, doc_id: idUnico, data: nuevaPausada }).catch(() => {});
        }

        // 3. Subir a PocketBase con negocio_id e ID forzado
        let negId = (typeof pb !== 'undefined' && pb.authStore && (pb.authStore.record?.negocio_id || pb.authStore.model?.negocio_id))
                    || (typeof negocio_id !== 'undefined' ? negocio_id : '')
                    || localStorage.getItem('pos_negocio_id_saas') || '';

        let payloadNube = {
            id: idUnico,
            doc_id: idUnico,
            negocio_id: negId,
            data: { ...nuevaPausada, sync_pendiente: false, en_nube: true }
        };

        if (typeof pb !== 'undefined' && navigator.onLine) {
            try {
                await pb.collection("pausadas").update(idUnico, payloadNube, { requestKey: null });
                nuevaPausada.sync_pendiente = false;
                nuevaPausada.en_nube = true;
            } catch (err) {
                try {
                    await pb.collection("pausadas").create(payloadNube, { requestKey: null });
                    nuevaPausada.sync_pendiente = false;
                    nuevaPausada.en_nube = true;
                } catch (errCreate) {
                    nuevaPausada.sync_pendiente = true;
                    console.warn("⚠️ Pausa guardada localmente, pendiente de subir:", errCreate);
                }
            }
            localStorage.setItem("pos_pausadas_v6", JSON.stringify(pausadas));
        }

        if (typeof limpiarCajaNegra === 'function') limpiarCajaNegra();
        else window.historialVentaActual = [];

        carV = [];
        forceWholesale = false;
        nombreVentaActual = "";
        window.idVentaPausadaActual = null;
 
        let badgeMayoreo = document.getElementById('v_mayoreo_status');
        if (badgeMayoreo) {
            badgeMayoreo.innerText = "MAYOREO: DESACTIVADO";
            badgeMayoreo.style.background = "#444";
            badgeMayoreo.style.color = "#bbb";
        }

        if (typeof window.renderV === 'function') window.renderV();
        if (typeof actualizarContadorPausadas === 'function') actualizarContadorPausadas();

        setTimeout(() => {
            let inputEscaner = document.getElementById('v_cod');
            if (inputEscaner) { inputEscaner.value = ''; inputEscaner.focus(); }
        }, 150);
    } finally {
        window._pausandoEnCurso = false;
    }
}
// =========================================================
// 2. RETOMAR VENTA (SIEMPRE FRESCA DESDE LA NUBE)
// =========================================================
window.retomarVenta = async function(idBuscar) {
    let idStr = String(idBuscar);
    let i = pausadas.findIndex(p => String(p.id) === idStr);
    if (i === -1) return;

    let ventaRecuperada = pausadas[i];

    // ☁️ Si hay internet y no está pendiente de subir, jalamos la versión más reciente de la nube
    if (typeof pb !== 'undefined' && navigator.onLine && !ventaRecuperada.sync_pendiente) {
        try {
            let regNube = await pb.collection("pausadas").getOne(idStr, { requestKey: null });
            if (regNube && regNube.data && typeof regNube.data === 'object') {
                ventaRecuperada = { ...regNube.data, id: idStr, doc_id: idStr, sync_pendiente: false, en_nube: true };
                pausadas[i] = ventaRecuperada;
                localStorage.setItem("pos_pausadas_v6", JSON.stringify(pausadas));
                if (window.dbLocal && dbLocal.pausadas) {
                    await dbLocal.pausadas.put({ id: idStr, doc_id: idStr, data: ventaRecuperada }).catch(() => {});
                }
            }
        } catch (err) {
            console.warn("⚠️ No se pudo refrescar la pausada desde la nube, usando copia local:", err);
        }
    }

    carV = Array.isArray(ventaRecuperada.items) ? [...ventaRecuperada.items] : [];
    nombreVentaActual = ventaRecuperada.nom || "Venta";
    window.idVentaPausadaActual = idStr;
    window.historialVentaActual = ventaRecuperada.caja_negra ? [...ventaRecuperada.caja_negra] : [];

    if (typeof registrarEventoVenta === 'function') {
        let cajero = (typeof usuarioActual !== 'undefined' && usuarioActual) ? usuarioActual : 'Desconocido';
        registrarEventoVenta("REANUDAR", `Venta "${nombreVentaActual}" despausada por [${cajero}]`);
    }

    if (typeof window.renderV === 'function') window.renderV();
    if (typeof cerrarModales === 'function') cerrarModales();
    if (typeof actualizarContadorPausadas === 'function') actualizarContadorPausadas();
};
// =========================================================
// 3. ELIMINAR VENTA PAUSADA
// =========================================================
function confirmarEliminarPausada() {
    let pinElemento = document.getElementById('auth_pausada_pin');
    let pinIngresado = pinElemento ? pinElemento.value : '';
    let pinCajero = (typeof usuariosData !== 'undefined' && usuariosData[usuarioActual]) ? usuariosData[usuarioActual].pin : null;
    let pinAdmin = (typeof usuariosData !== 'undefined' && usuariosData["Admin"]) ? usuariosData["Admin"].pin : null;

    if (pinIngresado !== pinCajero && pinIngresado !== pinAdmin) {
        alert("❌ PIN Incorrecto.");
        if (pinElemento) {
            pinElemento.value = '';
            pinElemento.focus();
        }
        return;
    }
    if (pinElemento) pinElemento.value = '';

    let idTarget = String(window.idPausadaAEliminar || (typeof idPausadaAEliminar !== 'undefined' ? idPausadaAEliminar : ''));
    let i = pausadas.findIndex(p => String(p.id) === idTarget || String(p.doc_id) === idTarget);
    
    if (i !== -1) {
        let ventaAEliminar = pausadas[i];
        let idReal = String(ventaAEliminar.id);

        pausadas.splice(i, 1);
        localStorage.setItem("pos_pausadas_v6", JSON.stringify(pausadas));

        if (window.dbLocal && dbLocal.pausadas) {
    dbLocal.pausadas.delete(idReal).catch(() => {});
}

        // ☁️ BORRADO DEFINITIVO EN LA NUBE
        if (typeof pb !== 'undefined' && navigator.onLine) {
            let payloadFantasma = { data: { nom: 'FANTASMA', items: [] } };
            pb.collection("pausadas").update(idReal, payloadFantasma, { requestKey: null })
              .then(() => pb.collection("pausadas").delete(idReal, { requestKey: null }).catch(() => {}))
              .catch(() => {
                  pb.collection("pausadas").delete(idReal, { requestKey: null }).catch(() => {});
              });
        }
    }

    actualizarContadorPausadas();

    let sucLimpia = String(typeof sucursalActual !== 'undefined' ? sucursalActual : '').replace(/📍/g, '').trim();
    pausadasFiltradas = pausadas.filter(p => {
        if (!p || p.nom === "FANTASMA") return false;
        if (!p.sucursal) return true;
        return (String(p.sucursal).replace(/📍/g, '').trim() === sucLimpia);
    });

    focusPausadaIndex = 0;
    if (typeof renderTablaPausadas === 'function') renderTablaPausadas();

    let modal = document.getElementById('modalAuthPausada');
    if (modal) modal.style.display = 'none';

    if (pausadasFiltradas.length === 0 && typeof cerrarModales === 'function') { 
        cerrarModales(); 
    }
}
// =========================================================
// 🛡️ PARCHE AUTO-DESTRUCTOR (CAZADOR DE ZOMBIES)
// =========================================================
if (!window.renderV_original_blindado) {
    window.renderV_original_blindado = window.renderV;
    
    window.renderV = function() {
        // Usamos carV directo (no window.carV) para leer el carrito real
        let carritoActual = (typeof carV !== 'undefined' && Array.isArray(carV)) ? carV : [];

        if (window.idVentaPausadaActual && carritoActual.length === 0) {
            let idSobrante = String(window.idVentaPausadaActual);
            window.idVentaPausadaActual = null; 
            nombreVentaActual = "";

            // 1. Borrar también de memoria local, localStorage e IndexedDB
            if (typeof pausadas !== 'undefined' && Array.isArray(pausadas)) {
                pausadas = pausadas.filter(p => String(p.id) !== idSobrante);
                localStorage.setItem("pos_pausadas_v6", JSON.stringify(pausadas));
            }
            if (window.dbLocal && dbLocal.pausadas) {
                dbLocal.pausadas.delete(idSobrante).catch(() => {});
            }
            if (typeof actualizarContadorPausadas === 'function') actualizarContadorPausadas();

            // 2. Borrar en nube o anotar como zombie si no hay internet
            if (typeof pb !== 'undefined') {
                if (navigator.onLine) {
                    (async () => {
                        try {
                            await pb.collection("pausadas").delete(idSobrante, { requestKey: null });
                            console.log("💥 Venta pausada cobrada/vaciada y borrada en nube.");
                        } catch (e) {
                            try {
                                let encontrado = await pb.collection("pausadas").getFirstListItem(`id="${idSobrante}" || doc_id="${idSobrante}"`, { requestKey: null });
                                if (encontrado && encontrado.id) {
                                    await pb.collection("pausadas").delete(encontrado.id, { requestKey: null });
                                }
                            } catch (errBusqueda) {}
                        }
                    })();
                } else {
                    console.log("📴 Sin conexión. Guardando ticket zombie para borrarlo luego.");
                    let pendientes = JSON.parse(localStorage.getItem('pos_zombies_pausadas') || '[]');
                    if (!pendientes.includes(idSobrante)) pendientes.push(idSobrante);
                    localStorage.setItem('pos_zombies_pausadas', JSON.stringify(pendientes));
                }
            }
        }
        
        if (typeof window.renderV_original_blindado === 'function') {
            window.renderV_original_blindado();
        }
    };
}
// =========================================================
// VARIABLES
// =========================================================

let pausadasFiltradas = [];

let focusPausadaIndex = 0;

let idPausadaAEliminar = null;



// =========================================================
// ABRIR PAUSADAS
// =========================================================

// =========================================================
// 1. ABRIR PAUSADAS (CON FILTRO ESTRICTO)
// =========================================================
function abrirPausadas() { 
    if(!Array.isArray(pausadas)) pausadas = [];

    let mapa = new Map();
    pausadas.forEach(p => {
        if(!p) return;
        if(!p.id) p.id = String(Date.now()) + Math.random();
        mapa.set(String(p.id), p);
    });
    pausadas = Array.from(mapa.values());

    if(carV && carV.length > 0) {
        if(confirm("⚠️ TIENES UNA VENTA EN CURSO.\n\n¿Deseas poner esta venta en PAUSA primero?")) {
            preguntarPausar();
        }
        return;
    }

    // 🌟 FILTRO ESTRICTO DE SUCURSAL
    let sucLimpia = String(typeof sucursalActual !== 'undefined' ? sucursalActual : 'Matriz').replace(/📍/g, '').trim().toLowerCase();

    pausadasFiltradas = pausadas.filter(p => {
        if(!p || p.nom === "FANTASMA") return false;
        let sucVenta = String(p.sucursal || 'Matriz').replace(/📍/g, '').trim().toLowerCase();
        return sucVenta === sucLimpia;
    });

    if(pausadasFiltradas.length === 0) {
        return alert("📋 No tienes ninguna venta en espera en esta sucursal.");
    }

    focusPausadaIndex = 0;
    renderTablaPausadas();

    let modal = document.getElementById('modalPausadas');
    if(modal) modal.style.display = 'block';
}

// =========================================================
// 2. ACTUALIZAR CONTADOR (CON FILTRO ESTRICTO)
// =========================================================
function actualizarContadorPausadas() {
    let lbl = document.getElementById('count_pausadas');
    if(!lbl) return;

    let mapa = new Map();
    pausadas.forEach(p => {
        if(p && p.id) mapa.set(String(p.id), p);
    });
    pausadas = Array.from(mapa.values());

    // 🌟 FILTRO ESTRICTO DE SUCURSAL
    let sucLimpia = String(typeof sucursalActual !== 'undefined' ? sucursalActual : 'Matriz').replace(/📍/g, '').trim().toLowerCase();

    lbl.innerText = pausadas.filter(p => {
        if(!p || p.nom === "FANTASMA") return false;
        let sucVenta = String(p.sucursal || 'Matriz').replace(/📍/g, '').trim().toLowerCase();
        return sucVenta === sucLimpia;
    }).length;
}
// =========================================================
// TABLA
// =========================================================

function renderTablaPausadas() {

    let html =
        pausadasFiltradas
            .map((p, index) => {

                let isFocused =
                    index === focusPausadaIndex;


                let bgRow =
                    isFocused
                        ? 'background:#e0f0ff; border-left: 4px solid var(--info);'
                        : '';


                return `
                    <tr
                        style="cursor:pointer; ${bgRow}"
                        onclick="retomarVenta('${String(p.id)}')"
                    >

                        <td>
                            ${isFocused ? '👉 ' : ''}
                            <b>
                                ${p.nom || 'Venta'}
                            </b>
                        </td>

                        <td>
                            ${(p.items || []).length} art.
                        </td>

                        <td>
                            $${parseFloat(
                                p.total || 0
                            ).toFixed(2)}
                        </td>

                        <td>

                            <button
                                style="
                                    background:var(--danger);
                                    color:white;
                                    border:none;
                                    padding:5px 10px;
                                    border-radius:5px;
                                "
                                onclick="
                                    event.stopPropagation();
                                    eliminarPausada('${String(p.id)}')
                                "
                            >
                                ✕
                            </button>

                        </td>

                    </tr>
                `;

            })
            .join('');


    let lista =
        document.getElementById(
            'p_lista'
        );


    if(lista) {
        lista.innerHTML = html;
    }
// =========================================================
// 📡 ESCÁNER EN VIVO: Sincronización celular-PC al instante
// =========================================================
if (typeof pb !== 'undefined') {
    pb.collection('pausadas').subscribe('*', function (e) {
        const pbId = String(e.record.id || '');
        const docId = String(e.record.doc_id || pbId);

        // 1. Si otro dispositivo CREÓ o ACTUALIZÓ una venta pausada:
        if (e.action === 'create' || e.action === 'update') {
            let registroNube = Object.assign({}, e.record.data || e.record);
            if (!registroNube.id) registroNube.id = docId;
            registroNube.pb_id = pbId;
            registroNube.updatedAt = registroNube.updatedAt || new Date(e.record.updated).getTime();

            let index = pausadas.findIndex(p =>
                String(p.id) === String(registroNube.id) ||
                String(p.id) === docId ||
                String(p.id) === pbId
            );

            if (index !== -1) {
                // Solo sobrescribimos si el de la nube es igual o más reciente
                let localTime = Number(pausadas[index].updatedAt || 0);
                if (registroNube.updatedAt >= localTime) {
                    pausadas[index] = registroNube;
                }
            } else {
                pausadas.push(registroNube);
            }

            if (window.dbLocal && dbLocal.pausadas) {
                dbLocal.pausadas.put(registroNube).catch(() => {});
            }
        }
        // 2. Si alguien la COBRÓ o ELIMINÓ, la borramos de RAM, localStorage e IndexedDB
        else if (e.action === 'delete') {
            pausadas = pausadas.filter(p =>
                String(p.id) !== docId &&
                String(p.id) !== pbId &&
                String(p.pb_id || '') !== pbId
            );
            if (window.dbLocal && dbLocal.pausadas) {
                dbLocal.pausadas.delete(docId).catch(() => {});
                if (pbId !== docId) dbLocal.pausadas.delete(pbId).catch(() => {});
            }
        }

        // Guardamos el estado sincronizado en localStorage para que no reviva al recargar
        try {
            localStorage.setItem("pos_pausadas_v6", JSON.stringify(pausadas));
        } catch (err) {}

        // 3. REACCIÓN AUTOMÁTICA EN PANTALLA
        if (typeof actualizarContadorPausadas === 'function') {
            actualizarContadorPausadas();
        }

        let modal = document.getElementById('modalPausadas');
        if (modal && modal.style.display === 'block') {
            let sucLimpia = String(typeof sucursalActual !== 'undefined' ? sucursalActual : 'Matriz').replace(/📍/g, '').trim().toLowerCase();

            pausadasFiltradas = pausadas.filter(p => {
                if (!p || p.nom === "FANTASMA") return false;
                let sucVenta = String(p.sucursal || 'Matriz').replace(/📍/g, '').trim().toLowerCase();
                return sucVenta === sucLimpia;
            });

            if (typeof renderTablaPausadas === 'function') {
                renderTablaPausadas();
            }
        }
    }).catch(err => console.warn("No se pudo iniciar el escáner de pausadas:", err));
}

}





// =========================================================
// ELIMINAR PAUSADA
// =========================================================

function eliminarPausada(idTarget) {

    idPausadaAEliminar =
        String(idTarget);


    let usuarioElemento =
        document.getElementById(
            'auth_pausada_user'
        );


    if(usuarioElemento) {

        usuarioElemento.innerText =
            typeof usuarioActual !== 'undefined'
                ? usuarioActual
                : 'Cajero';

    }


    let pinElemento =
        document.getElementById(
            'auth_pausada_pin'
        );


    if(pinElemento) {
        pinElemento.value = '';
    }


    let modal =
        document.getElementById(
            'modalAuthPausada'
        );


    if(modal) {

        modal.style.display =
            'block';

    }


    setTimeout(() => {

        if(pinElemento) {
            pinElemento.focus();
        }

    }, 100);

}









// =========================================================
// 🛑 FIN DEL BLOQUE MAESTRO DE VENTAS PAUSADAS
// =========================================================
// ====================================================================
// === MÓDULO DE COMPRAS (C-TAB) ===
// ====================================================================
function handleCompraScan(e) { 
    if(e.key === 'Enter') { 
        let c = document.getElementById('c_cod').value.trim(); 
        if(!c) return;
        
        // 🌟 1. ESCONDER ALERTA AL ESCANEAR UN CÓDIGO NUEVO
        let alertPromo = document.getElementById('c_promo_alert');
        if(alertPromo) alertPromo.style.display = 'none';

        if(inv[c]) { 
            let pOriginal = inv[c];
            let codMaestro = c;
            let pMaestro = pOriginal;

            if (pOriginal.grupo && inv[pOriginal.grupo]) {
                codMaestro = pOriginal.grupo;
                pMaestro = inv[codMaestro];
                
                alert(`⚠️ CÓDIGO DEPENDIENTE DETECTADO\n\n"${pOriginal.nom}" es un espejo.\n\nLa compra y el stock se registrarán directamente en su Producto Maestro:\n👉 ${pMaestro.nom}`);
                
                document.getElementById('c_cod').value = codMaestro;
            }

            // 🌟 2. RADAR DE PROMOCIONES ACTIVAS
            let hoy = (typeof getFechaLocal === 'function') ? getFechaLocal() : new Date().toISOString().split('T')[0];
            let promoActiva = null;
            let promoIndexReal = -1; // Guardaremos su posición en la base de datos

            if (typeof promociones !== 'undefined' && Array.isArray(promociones)) {
                promociones.forEach((pr, idx) => {
                    if (pr && (pr.cod === c || pr.cod === codMaestro) && 
                        (pr.sucursal === 'Todas' || pr.sucursal === sucursalActual || (!pr.sucursal && sucursalActual === 'Matriz')) && 
                        (!pr.fecha_ini || pr.fecha_ini === '' || pr.fecha_ini <= hoy) && 
                        (!pr.fecha_fin || pr.fecha_fin === '' || pr.fecha_fin >= hoy) && 
                        (!pr.limite || pr.limite === 0 || (pr.usadas||0) < pr.limite)) {
                        promoActiva = pr;
                        promoIndexReal = idx; 
                    }
                });
            }

            // 🌟 3. MOSTRAR EL BANNER SI SE DETECTA LA PROMOCIÓN
if (promoActiva && alertPromo) {
    // 1. Guardamos la promo en memoria para que las actualizaciones al teclear sean instantáneas
    window.promoActivaActual = promoActiva;

    let cajitaPv = document.getElementById('c_pv');
    
    // 2. Obtenemos el precio real del producto maestro (incluyendo sucursal si aplica)
    let precioMaestro = 0;
    if (typeof pMaestro !== 'undefined' && pMaestro) {
        if (pMaestro.pre_sucursales && typeof sucursalActual !== 'undefined' && pMaestro.pre_sucursales[sucursalActual] !== undefined) {
            precioMaestro = parseFloat(pMaestro.pre_sucursales[sucursalActual]) || 0;
        } else {
            precioMaestro = parseFloat(pMaestro.pv) || 0;
        }
    }

    // 3. REGLA CLAVE: Si el usuario está tecleando activamente en la casilla, usamos lo que escribe.
    // Si apenas se está abriendo/cargando el producto, manda SIEMPRE el precio del producto maestro.
    let usuarioEscribiendo = (document.activeElement === cajitaPv);
    let precioNormal = (usuarioEscribiendo && cajitaPv && cajitaPv.value !== "") 
        ? parseFloat(cajitaPv.value) 
        : (precioMaestro > 0 ? precioMaestro : (cajitaPv && cajitaPv.value ? parseFloat(cajitaPv.value) : 0));

    // Sincronizamos la casilla visual para borrar cualquier residuo del producto anterior
    if (cajitaPv && !usuarioEscribiendo && precioMaestro > 0) {
        cajitaPv.value = precioMaestro;
    }

    let txtPromo = "";

    if (promoActiva.tipo === 'desc') {
        let pPromo = precioNormal * (1 - (parseFloat(promoActiva.desc) / 100));
        txtPromo = `🎁 <b>¡TIENE PROMOCIÓN!</b> Descuento del <b>${promoActiva.desc}%</b>. Precio al público con promo: <b style="font-size:16px;" id="promo_precio_dinamico">$${pPromo.toFixed(2)}</b>`;
    } else if (promoActiva.tipo === 'nxm') {
        txtPromo = `🎁 <b>¡TIENE PROMOCIÓN!</b> Tipo 2x1: <b>LLEVA ${promoActiva.n} Y PAGA ${promoActiva.m}</b>.`;
    }
    
    // Inyectamos el texto, el botón y la 'X' para cerrar
    alertPromo.innerHTML = `
        <div style="position:relative; display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px; padding-right:15px;">
            <span style="flex:1; min-width:200px;">${txtPromo}</span>
            <button type="button" onclick="irEditarPromoDesdeCompras(${promoIndexReal})" style="background:#0d6efd; color:white; border:none; padding:6px 14px; border-radius:4px; font-weight:bold; cursor:pointer; box-shadow: 0 2px 4px rgba(0,0,0,0.2); transition: all 0.2s;">✏️ Editar/Eliminar Promo</button>
            <span onclick="this.parentElement.parentElement.style.display='none'" style="position:absolute; top:-5px; right:-10px; font-size:24px; color:#888; cursor:pointer; font-weight:bold; line-height:1;">&times;</span>
        </div>
    `;
    alertPromo.style.display = 'block';

    // 🚀 MAGIA EN VIVO: Si el usuario teclea un nuevo precio en c_pv, recalculamos el banner al vuelo
    if (cajitaPv && promoActiva.tipo === 'desc') {
        cajitaPv.addEventListener('input', function() {
            let nuevoPrecioManual = parseFloat(this.value) || 0;
            let nuevoPromo = nuevoPrecioManual * (1 - (parseFloat(promoActiva.desc)/100));
            let spanDinamico = document.getElementById('promo_precio_dinamico');
            if (spanDinamico) spanDinamico.innerText = "$" + nuevoPromo.toFixed(2);
        });
    }


                // =========================================================================
                // ✨ ACTUALIZADOR EN VIVO (AGREGADO SEGURO - SIN RALENTIZAR EL SISTEMA)
                // =========================================================================
                if (promoActiva.tipo === 'desc') {
                    // Atrapamos el <span> original que tu propio código inyectó arriba (sin cambiarle IDs)
                    let spanDinamico = alertPromo.querySelector('span'); 
                    
                    let recalcularPromo = function() {
                        // Esperamos 50 milisegundos para que tu calculadora haga lo suyo primero
                        setTimeout(() => { 
                            let cajaPV = document.getElementById('e_pv');
                            if (cajaPV && spanDinamico) {
                                let precioBaseVivo = parseFloat(cajaPV.value) || 0;
                                let pPromoVivo = precioBaseVivo * (1 - (parseFloat(promoActiva.desc) / 100));
                                spanDinamico.innerHTML = `🎁 <b>¡TIENE PROMOCIÓN!</b> Descuento del <b>${promoActiva.desc}%</b>. Precio al público con promo: <b style="font-size:16px; color:#8b6508;">$${pPromoVivo.toFixed(2)}</b>`;
                            }
                        }, 50);
                    };

                    // Le ponemos escuchadores directos a las 4 casillas clave (solo trabajan cuando tecleas)
                    ['e_pv', 'e_cos', 'e_gan', 'e_iva'].forEach(id => {
                        let caja = document.getElementById(id);
                        if (caja) {
                            // Borramos eventos viejos para que no se acumulen y saturen la memoria
                            if (caja.oninput_promo) caja.removeEventListener('input', caja.oninput_promo);
                            caja.oninput_promo = recalcularPromo;
                            caja.addEventListener('input', recalcularPromo);
                        }
                    });
                }
                // =========================================================================
            }

            // Continuamos llenando las cajas normalmente...
            document.getElementById('c_nom').value = pMaestro.nom || ""; 
            document.getElementById('c_dep').value = pMaestro.dep || "General"; 
            document.getElementById('c_tipo').value = pMaestro.tipo || "pieza";
            document.getElementById('c_cos').value = pMaestro.cos || 0; 
            document.getElementById('c_iva').value = pMaestro.iva || 0; 
            document.getElementById('c_pv').value = pMaestro.pv || 0; 
            document.getElementById('c_pm').value = pMaestro.pm || 0; 
            document.getElementById('c_md').value = pMaestro.md || 10; 
            document.getElementById('c_pm2').value = pMaestro.pm2 || 0; 
document.getElementById('c_md2').value = pMaestro.md2 || 50;
            let cReal = (pMaestro.cos || 0) * (1 + ((pMaestro.iva || 0) / 100));
            document.getElementById('c_real').value = cReal.toFixed(2);
            
            if (cReal > 0) {
                document.getElementById('c_gan').value = ((((pMaestro.pv || 0) / cReal) - 1) * 100).toFixed(2);
            } else {
                document.getElementById('c_gan').value = pMaestro.gan || 30;
            }

            setTimeout(() => { 
    let inpCant = document.getElementById('c_cant');
    if (inpCant) {
        inpCant.focus({ preventScroll: true }); 
        inpCant.select(); 
    }
    window.scrollTo(0, 0);
}, 50);
        } else {
            document.getElementById('c_nom').value = ""; 
            document.getElementById('c_dep').value = "General"; 
            document.getElementById('c_tipo').value = "pieza";
            document.getElementById('c_cos').value = ""; 
            document.getElementById('c_iva').value = "0"; 
            document.getElementById('c_gan').value = "30"; 
            document.getElementById('c_pv').value = ""; 
            document.getElementById('c_pm').value = ""; 
            document.getElementById('c_md').value = "10"; 
            document.getElementById('c_real').value = "0.00";
            alert("🛒 Producto no registrado.");
           setTimeout(() => { 
    let inpNom = document.getElementById('c_nom');
    if (inpNom) inpNom.focus({ preventScroll: true }); 
    window.scrollTo(0, 0);
}, 50);
        }
    } 
}
// ====================================================================
// 🚀 PUENTE: DE COMPRAS A EDICIÓN DE PROMOCIONES
// ====================================================================
window.irEditarPromoDesdeCompras = function(indexReal) {
    // 1. Cambiamos a la pestaña de promociones
    let btnPromo = document.getElementById('btn_pro-tab');
    if (btnPromo) btnPromo.click();
    
    // 2. Le damos medio segundo a la pantalla para dibujarse, y abrimos el editor
    setTimeout(() => {
        if (typeof editarPromo === 'function') {
            editarPromo(indexReal);
        }
    }, 300);
};

function actualizarCalculosCompra() {
    let costoBase = parseFloat(document.getElementById('c_cos').value) || 0; let impuestoPorcentaje = parseFloat(document.getElementById('c_iva').value) || 0;
    let costoReal = costoBase * (1 + (impuestoPorcentaje / 100));
    document.getElementById('c_real').value = costoReal.toFixed(2);
    calcVentaDesdeGanancia();
}

// ==========================================
// 🪄 MOTOR AUTOMÁTICO DE COMBOS (KITS)
// ==========================================
function autoArmarCombos() {
    // 1. Buscamos todos los combos/kits que tienes guardados en tu inventario
    let todosLosKits = Object.values(inv).filter(p => p.tipo === 'kit' && p.comp && p.comp.length > 0);

    todosLosKits.forEach(kit => {
        let cantidadDeCombosAFormar = Infinity;

        // 2. Revisamos si el cliente trae todos los artículos sueltos necesarios
        kit.comp.forEach(c => {
            let articuloEnCarrito = carV.find(x => x.cod === c.cod);
            if (articuloEnCarrito) {
                // Vemos para cuántos combos nos alcanza con este producto
                let alcances = Math.floor(articuloEnCarrito.can / c.can);
                if (alcances < cantidadDeCombosAFormar) cantidadDeCombosAFormar = alcances;
            } else {
                cantidadDeCombosAFormar = 0; // Falta este producto, abortamos el combo
            }
        });

        // 3. ¡Bingo! El cliente tiene todo lo necesario para armar el combo
        if (cantidadDeCombosAFormar > 0 && cantidadDeCombosAFormar !== Infinity) {
            
            // A. Descontamos los artículos individuales (para no cobrarlos doble)
            kit.comp.forEach(c => {
                let articuloEnCarrito = carV.find(x => x.cod === c.cod);
                articuloEnCarrito.can -= (c.can * cantidadDeCombosAFormar);
                articuloEnCarrito.subtotal = articuloEnCarrito.can * parseFloat(articuloEnCarrito.pre);
                articuloEnCarrito.final_subtotal = articuloEnCarrito.subtotal;
            });

            // B. Borramos de la pantalla los artículos que quedaron en cero
            carV = carV.filter(x => x.can > 0);

            // C. Insertamos el Combo estrella con su precio rebajado
            let comboExistente = carV.find(x => x.cod === kit.cod);
            let precioCombo = parseFloat(kit.pre) || 0; // Aquí toma el precio del Kit

            if (comboExistente) {
                comboExistente.can += cantidadDeCombosAFormar;
                comboExistente.subtotal = comboExistente.can * precioCombo;
                comboExistente.final_subtotal = comboExistente.subtotal;
            } else {
                carV.push({
                    cod: kit.cod,
                    nom: "✨ " + kit.nom,
                    can: cantidadDeCombosAFormar,
                    pre: precioCombo,
                    subtotal: precioCombo * cantidadDeCombosAFormar,
                    final_subtotal: precioCombo * cantidadDeCombosAFormar
                });
            }
        }
    });
}
function calcVentaDesdeGanancia() {
    let costoReal = parseFloat(document.getElementById('c_real').value) || 0; let porcentajeGanancia = parseFloat(document.getElementById('c_gan').value) || 0;
    let precioVenta = costoReal * (1 + (porcentajeGanancia / 100));
    precioVenta = Math.round(precioVenta * 2) / 2;
    document.getElementById('c_pv').value = precioVenta.toFixed(2);
}

function calcGananciaDesdeVenta() {
    let costoReal = parseFloat(document.getElementById('c_real').value) || 0;
    let precioVenta = parseFloat(document.getElementById('c_pv').value) || 0;

    // MAGIA MAESTRO-ESPEJO: Detectamos si este producto tiene un Jefe asignado
    let inputGrupo = document.getElementById('c_grupo');
    let codMaestro = inputGrupo ? inputGrupo.value.trim() : "";

    if (codMaestro && typeof inv !== 'undefined' && inv[codMaestro]) {
        let pMaestro = inv[codMaestro];

        // Usamos != null y > 0 para que un null o 0 no rompa el cálculo
        let cosProm = parseFloat(pMaestro.cos_promedio);
        let costoMaestro = (!isNaN(cosProm) && cosProm > 0) ? cosProm : (parseFloat(pMaestro.cos) || 0);
        let ivaMaestro = parseFloat(pMaestro.iva) || 0;

        costoReal = costoMaestro * (1 + (ivaMaestro / 100));

        if (precioVenta === 0) {
            precioVenta = parseFloat(pMaestro.pv) || 0;
        }
    }

    if (costoReal > 0) {
        document.getElementById('c_gan').value = (((precioVenta / costoReal) - 1) * 100).toFixed(2);
    } else {
        document.getElementById('c_gan').value = "0.00";
    }
}

function manualAddToList() {
    let c = document.getElementById('c_cod').value.trim(); if(!c) return alert("⚠️ Código.");
    let nomInput = document.getElementById('c_nom').value.trim() || "Producto"; let depInput = document.getElementById('c_dep').value.trim() || "General"; let tipoInput = document.getElementById('c_tipo').value || "pieza";
    let gananciaActual = parseFloat(document.getElementById('c_gan').value) || 0; let cosInput = parseFloat(document.getElementById('c_cos').value) || 0;
    let ivaInput = parseFloat(document.getElementById('c_iva').value) || 0; let pvInput = parseFloat(document.getElementById('c_pv').value) || 0;
    let pmInput = parseFloat(document.getElementById('c_pm').value) || pvInput;  let mdInput = parseFloat(document.getElementById('c_md').value) || 10;
    let pm2Input = parseFloat(document.getElementById('c_pm2').value) || 0;
let md2Input = parseFloat(document.getElementById('c_md2').value) || 0;
    if(!inv[c]) {
    inv[c] = { nom: nomInput, dep: depInput, tipo: tipoInput, gan: gananciaActual, iva: ivaInput, cos: cosInput, pv: pvInput, pm: pmInput, md: mdInput, pm2: pm2Input, md2: md2Input, stock: {}, sold_without_stock: {} };
} else { 
    inv[c].nom = nomInput; inv[c].dep = depInput; inv[c].tipo = tipoInput; inv[c].gan = gananciaActual; inv[c].iva = ivaInput; inv[c].cos = cosInput; inv[c].pv = pvInput; inv[c].pm = pmInput; inv[c].md = mdInput; inv[c].pm2 = pm2Input; inv[c].md2 = md2Input; 
}
    carC.push({ cod: c, nom: inv[c].nom, can: parseFloat(document.getElementById('c_cant').value) || 1, cos: parseFloat(document.getElementById('c_real').value) || cosInput, cos_base: cosInput, iva: ivaInput, desc: 0 }); 
    focusCompraIndex = carC.length - 1; renderC(); 
    document.getElementById('c_cod').value = ''; document.getElementById('c_cod').focus(); 
}

function renderC() { 
    // 🛑 1. GUARDAMOS LA POSICIÓN DE LA PANTALLA ANTES DE REDIBUJAR
    let panelIzq = document.querySelector('#c-tab .panel-izq');
    let scrollTopAnterior = panelIzq ? panelIzq.scrollTop : 0;

    let t = 0; 
    let htmlItems = carC.map((x, i) => { 
        let prodOriginal = inv[x.cod] || {};
        if (x.pre === undefined) {
            if (prodOriginal.pre_sucursales && prodOriginal.pre_sucursales[sucursalActual] !== undefined) { x.pre = prodOriginal.pre_sucursales[sucursalActual]; x.solo_sucursal = true; } 
            else { x.pre = prodOriginal.pv || 0; x.solo_sucursal = false; }
        }
        let subtotalBruto = x.can * x.cos; let descuentoEfectivo = subtotalBruto * ((x.desc || 0) / 100); let subtotalNeto = subtotalBruto - descuentoEfectivo;
        t += subtotalNeto; 
        let isFocused = (i === focusCompraIndex); let bgRow = isFocused ? 'background:#e0f0ff; border-left: 4px solid var(--s);' : ''; 

        return `<tr style="${bgRow}; border-bottom: 1px solid #f1f5f9;">
            <!-- 1. Producto (20% - Compacto y pegado a la cantidad) -->
            <td style="padding: 8px 10px; vertical-align: middle; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;">
                <div style="font-weight: bold; font-size: 13px; color: #1e293b;">
                    ${isFocused ? '👉 ' : ''}${x.nom}
                </div>
                <small style="color: #64748b; font-size: 11px;">${x.cod}</small>
            </td>

            <!-- 2. Cantidad (11%) -->
            <td style="padding: 8px 4px; text-align: center; vertical-align: middle;">
                <input type="number" value="${x.can}" 
                       style="width: 50px; text-align: center; padding: 6px 2px; border: 1px solid #cbd5e1; border-radius: 4px; font-size: 13px; font-weight: bold;" 
                       onchange="carC[${i}].can=parseFloat(this.value)||1; focusCompraIndex=${i}; renderC()" 
                       ${isFocused ? 'autofocus' : ''}>
            </td>

            <!-- 3. Costo Unitario (15%) -->
            <td style="padding: 8px 4px; text-align: center; vertical-align: middle;">
                <div style="display: inline-flex; align-items: center; background: white; border: 1px solid #cbd5e1; border-radius: 4px; padding: 3px 6px;">
                    <span style="color: #64748b; font-size: 12px; margin-right: 3px;">$</span>
                    <input type="number" value="${x.cos.toFixed(2)}" 
                           style="width: 60px; text-align: right; border: none; outline: none; padding: 2px 0; font-size: 13px;" 
                           onchange="carC[${i}].cos=parseFloat(this.value)||0; focusCompraIndex=${i}; renderC()">
                </div>
            </td>

            <!-- 4. Descuento % (13%) -->
            <td style="padding: 8px 4px; text-align: center; vertical-align: middle;">
                <div style="display: inline-flex; align-items: center; background: white; border: 1px solid #cbd5e1; border-radius: 4px; padding: 3px 5px;">
                    <input type="number" value="${x.desc || 0}" 
                           style="width: 40px; text-align: center; border: none; outline: none; padding: 2px 0; color: var(--danger, #dc3545); font-weight: bold; font-size: 13px;" 
                           onchange="carC[${i}].desc=parseFloat(this.value)||0; focusCompraIndex=${i}; renderC()">
                    <span style="color: #64748b; font-size: 12px; margin-left: 2px;">%</span>
                </div>
            </td>

            <!-- 5. Precio Venta (16%) -->
            <td style="padding: 8px 4px; text-align: center; vertical-align: middle;">
                <div style="display: inline-flex; align-items: center; background: white; border: 1.5px solid #93c5fd; border-radius: 4px; padding: 3px 6px;">
                    <span style="color: var(--p, #0056b3); font-size: 12px; font-weight: bold; margin-right: 3px;">$</span>
                    <input type="number" value="${parseFloat(x.pre).toFixed(2)}" 
                           style="width: 62px; text-align: right; font-weight: bold; color: var(--p, #0056b3); border: none; outline: none; padding: 2px 0; font-size: 13px;" 
                           onchange="carC[${i}].pre=parseFloat(this.value)||0; focusCompraIndex=${i}; renderC()">
                </div>
            </td>

            <!-- 6. Subtotal (13%) -->
            <td style="padding: 8px 6px; text-align: center; vertical-align: middle; white-space: nowrap;">
                <span style="font-weight: 800; color: #1e293b; font-size: 13px;">$${subtotalNeto.toFixed(2)}</span>
                ${x.desc > 0 ? `<br><small style="color: var(--danger, #dc3545); font-size: 11px;">- $${descuentoEfectivo.toFixed(2)}</small>` : ''}
            </td>

            <!-- 7. Acciones (12%) -->
            <td style="padding: 8px 4px; text-align: center; vertical-align: middle; white-space: nowrap;">
                <button title="Comprar por Caja" style="background: #0ea5e9; color: white; border: none; padding: 6px 8px; border-radius: 5px; cursor: pointer; font-size: 13px;" onclick="abrirCalculadoraCaja(${i})">📦</button>
                <button title="Eliminar" style="background: #ef4444; color: white; border: none; padding: 6px 9px; border-radius: 5px; cursor: pointer; font-size: 13px; margin-left: 2px;" onclick="window.eliminarItemC(${i})">✕</button>
            </td>
        </tr>`;
    }).join('');

    let thead = `<thead style="background:#f8f9fa;"><tr><th style="text-align:left;">Producto</th><th style="text-align:left;">Cant.</th><th style="text-align:left;">Costo Unit.</th><th style="text-align:left;">Desc. %</th><th style="text-align:left; color:var(--p);">Precio Vta.</th><th style="text-align:left;">Subtotal</th><th>Acciones</th></tr></thead>`;
    document.getElementById('c_lista_tab').innerHTML = carC.length > 0 ? thead + htmlItems : ''; 
    document.getElementById('c_total_inv').innerText = t.toFixed(2); 

    // 🛑 3. RESTAURAMOS EL SCROLL AL INSTANTE (Así la pantalla no brinca)
    if (panelIzq) panelIzq.scrollTop = scrollTopAnterior;

    // 🛑 4. SILENCIAMOS EL SALTO HACIA LA BARRA DE BÚSQUEDA USANDO "preventScroll"
    setTimeout(() => { 
        let inputCod = document.getElementById('c_cod'); 
        if (inputCod && document.activeElement.tagName !== 'INPUT') {
            inputCod.focus({ preventScroll: true }); 
        }
    }, 50);
}





// Controla el comportamiento al cambiar el método de pago principal
function evaluarMetodoSeleccionado() {
    let met = document.getElementById('c_metodo_pago').value;
    let chkInv = document.getElementById('c_inventario_inicial');
    let inputProv = document.getElementById('c_proveedor');

    // Si eligen Pago Mixto, desmarcamos inventario inicial por consistencia
    if (met === "Mixto" && chkInv) {
        chkInv.checked = false;
    }
    
    // Si eligen crédito, le damos un sutil recordatorio visual para el proveedor
    if (met === "Credito" && inputProv) {
        inputProv.style.borderColor = "#dc3545"; 
        inputProv.placeholder = "⚠️ ESCRIBE EL NOMBRE DEL PROVEEDOR AQUÍ...";
    } else if (inputProv) {
        inputProv.style.borderColor = "#ccc";
        inputProv.placeholder = "Nombre de proveedor o General...";
    }
}

// Controla el comportamiento al marcar la casilla de Inventario Inicial
function evaluarInventarioInicial(checkbox) {
    let selectMetodo = document.getElementById('c_metodo_pago');
    if (checkbox.checked && selectMetodo) {
        // Al ser inventario inicial, forzamos temporalmente a efectivo simulado
        // ya que la función maestra 'procesarGuardadoEInventario' saltará los flujos de dinero
        selectMetodo.value = "Efectivo"; 
    }
}


// ==========================================
// 🛠️ HERRAMIENTAS DE INTEGRACIÓN CON POCKETBASE
// ==========================================

// 1. "El Aplanador": Elimina carpetas 'data' anidadas (efecto muñeca matrioshka)
window.limpiarProductoParaNube = function(obj) {
    if (!obj) return {};
    let limpio = { ...obj };
    while (limpio.data !== undefined) {
        let dataInterna = typeof limpio.data === 'object' && limpio.data !== null ? limpio.data : {};
        delete limpio.data;
        limpio = { ...dataInterna, ...limpio };
    }
    delete limpio.id; 
    delete limpio.collectionId; 
    delete limpio.collectionName; 
    delete limpio.created; 
    delete limpio.updated;
    return limpio;
};

// 2. Guardado Seguro: Busca por doc_id exacto (sin alterar el código) y actualiza o crea
window.guardarProductoEnNube = async function(codigoReal, objetoProducto) {
    let clientePB = typeof pb !== 'undefined' ? pb : (typeof db !== 'undefined' ? db : null);
    if (!clientePB) return;
    
    try {
        let codStr = String(codigoReal);
        let prodLimpio = window.limpiarProductoParaNube(objetoProducto);

        // Busca si el producto ya existe en PocketBase por su código real
        let existentes = await clientePB.collection('inventario').getList(1, 1, {
            filter: `doc_id = '${codStr}'`,
            requestKey: null
        }).catch(() => ({ items: [] }));

        let payload = {
            doc_id: codStr,
            data: prodLimpio
        };

        if (existentes.items && existentes.items.length > 0) {
            // Si ya existe, actualiza usando su ID interno real de PocketBase
            let idInternoPB = existentes.items[0].id;
            await clientePB.collection('inventario').update(idInternoPB, payload);
        } else {
            // Si no existe, crea un nuevo registro sin alterar el doc_id
            await clientePB.collection('inventario').create(payload);
        }
    } catch (e) {
        console.error("Error guardando producto en nube:", codigoReal, e);
    }
};
// ====================================================================
// 🧹 SANITIZADOR UNIFICADO DE TIPOS DE DATOS (BLINDAJE DE RAM Y NUBE)
// ====================================================================
function normalizarProducto(p) {
    if (!p || typeof p !== 'object') p = {};

    // 1. Forzar que stock sea SIEMPRE un Objeto por sucursales
    if (typeof p.stock !== 'object' || p.stock === null || Array.isArray(p.stock)) {
        let valNumerico = parseFloat(p.stock) || parseFloat(p.existencia) || 0;
        p.stock = {};
        p.stock[sucursalActual || "Matriz"] = valNumerico;
    }

    // 2. Forzar que sold_without_stock sea Objeto
    if (typeof p.sold_without_stock !== 'object' || p.sold_without_stock === null || Array.isArray(p.sold_without_stock)) {
        p.sold_without_stock = {};
    }

    // 3. Forzar números estrictos en precios y costos
    p.pv = parseFloat(p.pv) || 0;
    p.cos = parseFloat(p.cos) || 0;
    p.pm = parseFloat(p.pm) || p.pv;
    p.gan = parseFloat(p.gan) || 0;
    p.iva = parseFloat(p.iva) || 0;

    // 4. Forzar que updatedAt sea un Timestamp válido
    p.updatedAt = parseInt(p.updatedAt) || Date.now();

    // 5. Arreglos y texto
    p.nom = String(p.nom || "Producto Sin Nombre").trim();
    p.dep = String(p.dep || "General").trim();
    p.tipo = String(p.tipo || "pieza").trim();
    p.comp = Array.isArray(p.comp) ? p.comp : [];

    return p;
}

// ==========================================
// 📦 LÓGICA DE COMPRAS DE PROVEEDORES
// ==========================================

let isGuardandoCompra = false; // Candado anti-doble clic

window.finalizarCompra = async function() { 
    if (isGuardandoCompra) return; 
    if (typeof carC === 'undefined' || carC.length === 0) return; 

    let totalCompra = carC.reduce((acc, x) => acc + ((x.can * x.cos) * (1 - (x.desc||0)/100)), 0); 
    
    let inputMetodo = document.getElementById('c_metodo_pago');
    let inputProveedor = document.getElementById('c_proveedor');
    let inputInventario = document.getElementById('c_inventario_inicial');

    if (!inputMetodo) return alert("❌ ERROR: El sistema no encuentra el menú de Método de Pago.");

    let met = inputMetodo.value; 
    let prov = inputProveedor ? inputProveedor.value.trim() : "";
    let esInventarioInicial = inputInventario ? inputInventario.checked : false;

    let sucReal = String(typeof sucursalActual !== 'undefined' ? sucursalActual : "Matriz").replace(/📍/g, '').trim();
    let esPagoCredito = (met === "Credito" || met === "Crédito" || met.toLowerCase().includes("crédito"));

    if (!esInventarioInicial && esPagoCredito && !prov) {
        return alert("❌ Error: Para registrar una compra a CRÉDITO es obligatorio escribir el nombre del Proveedor.");
    }

    if (esInventarioInicial) {
        isGuardandoCompra = true;
        try {
            await window.procesarGuardadoEInventario(totalCompra, "Inventario Inicial", { metodo: "Inventario Inicial", sucursal: sucReal });
            alert("✅ Inventario inicial cargado con éxito.");
        } catch (e) { console.error(e); } finally { isGuardandoCompra = false; }
    } else if (met === "Mixto") {
        if (typeof abrirPagoMixtoCompra === 'function') abrirPagoMixtoCompra(totalCompra); 
    } else if (esPagoCredito) {
        isGuardandoCompra = true;
        try {
            let metaPago = { metodo: met, es_credito: true, monto_credito: totalCompra, sucursal: sucReal };
            await window.procesarGuardadoEInventario(totalCompra, met, metaPago);
            alert("✅ Compra a crédito registrada en la sucursal: " + sucReal);
        } catch (e) { console.error(e); } finally { isGuardandoCompra = false; }
    } else {
        isGuardandoCompra = true;
        try {
            let metaPago = { metodo: met, sucursal: sucReal, cajas_afectadas: met === "Efectivo" ? { "Caja_Actual": totalCompra } : { "Banco_Directo": totalCompra } };
            await window.procesarGuardadoEInventario(totalCompra, met, metaPago);
            alert("✅ Compra directa procesada en la sucursal: " + sucReal);
        } catch (e) { console.error(e); } finally { isGuardandoCompra = false; }
    }
};

// ====================================================================
// 🛒 GUARDADO DE COMPRAS E INVENTARIO (CON RADAR DE ERRORES EN NUBE)
// ====================================================================
window.procesarGuardadoEInventario = async function(totalCompra, metodoNombre, metaPago) {
    if (window._guardandoCompraActiva) {
        console.warn("⏳ Bloqueando doble clic. La compra ya se está procesando...");
        return;
    }
    window._guardandoCompraActiva = true;

    try {
        const prov = document.getElementById('c_proveedor') ? document.getElementById('c_proveedor').value.trim() : "";
        const esInventarioInicial = document.getElementById('c_inventario_inicial') ? document.getElementById('c_inventario_inicial').checked : false;
        const suc = typeof sucursalActual !== 'undefined' ? sucursalActual : '';
        const usr = typeof usuarioActual !== 'undefined' ? usuarioActual : 'Admin';
        const hoy = typeof getFechaLocal === 'function' ? getFechaLocal() : new Date().toISOString().split('T')[0];
        const horaActual = new Date().toLocaleTimeString();
        const esOfflineCompra = !navigator.onLine;
        const idCompra = Date.now() + "_" + suc + "_" + String(Math.floor(Math.random() * 1000000));

        const itemsCompraClon = JSON.parse(JSON.stringify(carC || []));
        const productosAfectados = new Set();
        const kardexNuevos = [];

        // --- 1. ACTUALIZACIÓN LOCAL INSTANTÁNEA (RAM + INDEXEDDB + KÁRDEX) ---
        for (let x of itemsCompraClon) {
            try {
                const ahoraMs = Date.now();
                const prod = inv[x.cod];
                if (!prod) continue;

                const cantComprada = parseFloat(x.can) || 0;
                if (cantComprada <= 0) continue;

                if (prod.tipo === 'kit' && Array.isArray(prod.comp) && prod.comp.length > 0) {
                    for (let c of prod.comp) {
                        const codComp = String(c.cod);
                        const maestroComp = typeof obtenerProductoMaestro === 'function' ? obtenerProductoMaestro(codComp) : inv[codComp];
                        const cantTotalAumentar = (parseFloat(c.can) || 1) * cantComprada;

                        if (maestroComp) {
                            const codRealComp = String(maestroComp.id || maestroComp.cod || codComp);
                            if (!maestroComp.stock || typeof maestroComp.stock !== 'object') maestroComp.stock = {};
                            const stockAntesComp = parseFloat(maestroComp.stock[suc]) || 0;
                            const stockDespuesComp = parseFloat((stockAntesComp + cantTotalAumentar).toFixed(3));

                            maestroComp.stock[suc] = stockDespuesComp;
                            maestroComp.updatedAt = ahoraMs;
                            maestroComp.sync_pendiente = true;
                            productosAfectados.add(codRealComp);

                            const idKComp = `${ahoraMs}_${Math.floor(Math.random() * 1000)}`;
                            let regKComp = {
                                id: idKComp,
                                doc_id: idKComp,
                                timestamp_ms: ahoraMs,
                                fecha: hoy,
                                hora: horaActual,
                                codigo: codRealComp,
                                nombre: maestroComp.nom || prod.nom,
                                tipo: esInventarioInicial ? "CARGA INICIAL" : "COMPRA",
                                cantidad: cantTotalAumentar,
                                stock_antes: stockAntesComp,
                                stock_despues: stockDespuesComp,
                                precio: parseFloat(maestroComp.pv) || 0,
                                costo: parseFloat(maestroComp.cos) || 0,
                                sucursal: suc,
                                cajero: usr,
                                id_venta: idCompra,
                                calculado_local: esOfflineCompra,
                                origen_calculado_local: esOfflineCompra,
                                sync_pendiente: true
                            };
                            if (typeof window.preprocesarMovimientoKardex === 'function') {
                                regKComp = window.preprocesarMovimientoKardex(regKComp) || regKComp;
                            }
                            kardexNuevos.push(regKComp);
                        }
                    }
                } else {
                    const maestro = typeof obtenerProductoMaestro === 'function' ? obtenerProductoMaestro(x.cod) : inv[x.cod];
                    const codMaestro = String(maestro.id || maestro.cod || x.cod);

                    let stockAntesReal = 0;
                    if (maestro.stock && typeof maestro.stock === 'object') {
                        stockAntesReal = parseFloat(maestro.stock[suc]) || 0;
                    } else {
                        stockAntesReal = parseFloat(maestro.stock) || parseFloat(maestro.existencia) || parseFloat(maestro.can) || 0;
                    }

                    const stockDespuesReal = parseFloat((stockAntesReal + cantComprada).toFixed(3));
                    if (!maestro.stock || typeof maestro.stock !== 'object') maestro.stock = {};
                    maestro.stock[suc] = stockDespuesReal;

                    let costoCompraUnitarioBase = 0;
                    if (x.cos_base !== undefined) {
                        costoCompraUnitarioBase = parseFloat(x.cos_base);
                        if (x.iva !== undefined) prod.iva = x.iva;
                    } else if (x.cos !== undefined) {
                        costoCompraUnitarioBase = parseFloat(x.cos / (1 + ((prod.iva || 0) / 100)));
                    }

                    if (costoCompraUnitarioBase > 0) {
                        const costoHistorico = prod.cos_promedio !== undefined ? parseFloat(prod.cos_promedio) : (parseFloat(prod.cos) || 0);
                        const valorViejo = Math.max(0, stockAntesReal) * costoHistorico;
                        const valorNuevo = cantComprada * costoCompraUnitarioBase;
                        const piezasTotales = Math.max(0, stockAntesReal) + cantComprada;
                        const costoPromedio = piezasTotales > 0 ? ((valorViejo + valorNuevo) / piezasTotales) : costoCompraUnitarioBase;

                        prod.cos_promedio = parseFloat(costoPromedio.toFixed(2));
                        prod.cos = parseFloat(costoCompraUnitarioBase.toFixed(2));
                    }

                    if (x.pre !== undefined) {
                        if (x.solo_sucursal) {
                            if (!prod.pre_sucursales) prod.pre_sucursales = {};
                            prod.pre_sucursales[suc] = parseFloat(x.pre);
                        } else {
                            prod.pv = parseFloat(x.pre);
                            if (prod.pre_sucursales && prod.pre_sucursales[suc] !== undefined) delete prod.pre_sucursales[suc];
                        }
                    }

                    prod.updatedAt = ahoraMs;
                    prod.sync_pendiente = true;
                    prod.stock_pendiente = esOfflineCompra; // 👈 Aquí va prod
                    productosAfectados.add(String(prod.id || x.cod));

                    if (maestro !== prod) {
                        maestro.updatedAt = ahoraMs;
                        maestro.sync_pendiente = true;
                        maestro.stock_pendiente = esOfflineCompra; // 👈 Aquí va maestro (no maestroComp)
                        productosAfectados.add(codMaestro);
                    }
                    const conceptoKardex = esInventarioInicial ? "CARGA INICIAL" : "COMPRA";
                    const idKCompra = `${ahoraMs}_${Math.floor(Math.random() * 1000)}`;
                    let regKardex = {
                        id: idKCompra,
                        doc_id: idKCompra,
                        timestamp_ms: ahoraMs,
                        fecha: hoy,
                        hora: horaActual,
                        codigo: codMaestro,
                        nombre: prod.nom || 'Producto',
                        tipo: conceptoKardex,
                        cantidad: cantComprada,
                        stock_antes: stockAntesReal,
                        stock_despues: stockDespuesReal,
                        precio: parseFloat(x.pre || prod.pv || 0),
                        costo: parseFloat(x.cos || prod.cos || 0),
                        sucursal: suc,
                        cajero: usr,
                        id_venta: idCompra,
                        calculado_local: esOfflineCompra,
                        origen_calculado_local: esOfflineCompra,
                        sync_pendiente: true
                    };

                    if (typeof window.preprocesarMovimientoKardex === 'function') {
                        regKardex = window.preprocesarMovimientoKardex(regKardex) || regKardex;
                    }
                    kardexNuevos.push(regKardex);
                }
            } catch (errorItem) {
                console.error("Error procesando producto en compra:", x.cod, errorItem);
            }
        }

        // Guardar productos afectados en IndexedDB y localStorage
        const arrProdsGuardar = Array.from(productosAfectados).map(c => inv[c]).filter(Boolean);
        if (window.dbLocal && dbLocal.productos && arrProdsGuardar.length > 0) {
            await dbLocal.productos.bulkPut(arrProdsGuardar).catch(() => {});
        }
        try { localStorage.setItem("pos_precision_v6", JSON.stringify(inv)); } catch (e) {}

        // Guardar movimientos en Kárdex local (RAM + IndexedDB)
        if (kardexNuevos.length > 0) {
            if (Array.isArray(window.historialKardex)) window.historialKardex.unshift(...kardexNuevos);
            if (Array.isArray(window.kardex)) window.kardex.unshift(...kardexNuevos);
            if (window.dbLocal && dbLocal.kardex) {
                await dbLocal.kardex.bulkPut(kardexNuevos).catch(() => {});
            }
            window.kardexIndexado = null;
        }

        // Guardar el ticket de compra localmente con bandera pendiente
        const objetoCompra = {
            id: idCompra,
            doc_id: String(idCompra),
            fecha: hoy,
            hora: horaActual,
            cajero: usr,
            sucursal: suc,
            proveedor: prov || "General",
            metodo: metodoNombre,
            total: totalCompra,
            items: itemsCompraClon,
            updatedAt: Date.now(),
            sync_pendiente: true,
            ...metaPago
        };

        if (typeof compras === 'undefined') window.compras = [];
        compras.push(objetoCompra);

        if (metodoNombre && metodoNombre.toLowerCase().includes("efectivo")) {
            const esMixtoEspecial = metaPago && metaPago.metodo === "Mixto Especial";
            if (!esMixtoEspecial && typeof window.actualizarAcumuladorSesion === 'function') {
                window.actualizarAcumuladorSesion('compra_efectivo', totalCompra);
            }
        }

        if (compras.length > 100) compras = compras.slice(-100);
        try {
            localStorage.setItem("pos_compras_local", JSON.stringify(compras));
        } catch (e) {
            compras = compras.slice(-25);
            try { localStorage.setItem("pos_compras_local", JSON.stringify(compras)); } catch (_) {}
        }

        // Auditoría contable local
        if (metaPago && metaPago.metodo === "Mixto Especial" && metaPago.cajas_afectadas) {
            const cajas = metaPago.cajas_afectadas;
            for (let cajeroAfectado of Object.keys(cajas)) {
                const montoRetirado = parseFloat(cajas[cajeroAfectado]) || 0;
                if (montoRetirado > 0 && cajeroAfectado !== "Banco_Directo") {
                    const idMov = Date.now() + Math.floor(Math.random() * 1000);
                    const nuevoRetiro = {
                        id: idMov,
                        fecha: hoy,
                        hora: horaActual,
                        cajero: cajeroAfectado,
                        sucursal: suc,
                        tipo: 'Retiro',
                        monto: montoRetirado,
                        motivo: `COMPRA MIXTA ESP. (Fondo tomado por Admin para proveedor: ${prov || "General"})`
                    };
                    if (typeof movimientos !== 'undefined') {
                        movimientos.push(nuevoRetiro);
                        try { localStorage.setItem("pos_movimientos_v1", JSON.stringify(movimientos)); } catch (e) {}
                    }
                }
            }
        }

        // Libreta del proveedor local
        let idProveedorActualizar = null;
        if (metaPago && metaPago.es_credito && metaPago.monto_credito > 0) {
            const nomInput = prov || "Proveedor General";
            const nomLimpio = nomInput.split('_')[0];
            const sucLimpia = String(suc || "").replace(/📍/g, '').trim();
            idProveedorActualizar = nomLimpio + "_" + sucLimpia;

            if (typeof proveedores === 'undefined') window.proveedores = {};
            if (!proveedores[idProveedorActualizar]) {
                proveedores[idProveedorActualizar] = { nom: nomLimpio, sucursal: sucLimpia, saldo: 0, historial: [] };
            } else {
                proveedores[idProveedorActualizar].nom = nomLimpio;
                proveedores[idProveedorActualizar].sucursal = sucLimpia;
            }

            proveedores[idProveedorActualizar].saldo = (proveedores[idProveedorActualizar].saldo || 0) + metaPago.monto_credito;
            if (!proveedores[idProveedorActualizar].historial) proveedores[idProveedorActualizar].historial = [];
            proveedores[idProveedorActualizar].historial.push({
                fecha: hoy,
                hora: horaActual,
                tipo: 'Compra',
                monto: metaPago.monto_credito,
                detalle: `Folio Ticket Nube: ${idCompra}`
            });
            proveedores[idProveedorActualizar].sync_pendiente = true;

            try { localStorage.setItem("pos_proveedores_v1", JSON.stringify(proveedores)); } catch (e) {}
            if (typeof renderProveedores === 'function') renderProveedores();
        }

        // --- 2. LIMPIAR PANTALLA DE INMEDIATO (0ms DE ESPERA DE RED) ---
        carC = [];
        if (typeof renderC === 'function') renderC();
        if (typeof renderI === 'function') renderI();
        if (typeof renderCorte === 'function') renderCorte();
        const checkInventario = document.getElementById('c_inventario_inicial');
        if (checkInventario && checkInventario.checked) checkInventario.checked = false;

        // --- 3. SINCRONIZACIÓN CON POCKETBASE EN SEGUNDO PLANO ---
        if (typeof pb !== 'undefined' && navigator.onLine) {
            (async () => {
                const miNegocioId = (pb.authStore?.isValid && pb.authStore.model?.negocio_id)
                    ? pb.authStore.model.negocio_id
                    : localStorage.getItem('pos_negocio_id_saas');

                // A. Subir movimientos de Kárdex
                for (let movK of kardexNuevos) {
                    try {
                        const { sync_pendiente, _ts, _txt, _suc, ...limpioK } = movK;
                        await pb.collection('kardex').create({
                            negocio_id: miNegocioId,
                            doc_id: movK.doc_id,
                            stock_antes: movK.stock_antes,
                            stock_despues: movK.stock_despues,
                            data: limpioK
                        }, { requestKey: null });
                        movK.sync_pendiente = false;
                        if (window.dbLocal && dbLocal.kardex) await dbLocal.kardex.put(movK).catch(() => {});
                    } catch (e) {
                        console.warn("⚠️ Kardex de compra quedó pendiente para subir:", e);
                    }
                }

                // B. Subir suma de inventario en nube (protección multicaja)
                const deltasPorCodigo = {};
                for (let x of itemsCompraClon) {
                    const p = inv[x.cod];
                    if (!p) continue;
                    const cantC = parseFloat(x.can) || 0;
                    if (p.tipo === 'kit' && Array.isArray(p.comp)) {
                        p.comp.forEach(c => {
                            const m = typeof obtenerProductoMaestro === 'function' ? obtenerProductoMaestro(c.cod) : inv[c.cod];
                            const codC = String(m?.id || m?.cod || c.cod);
                            deltasPorCodigo[codC] = (deltasPorCodigo[codC] || 0) + ((parseFloat(c.can) || 1) * cantC);
                        });
                    } else {
                        const m = typeof obtenerProductoMaestro === 'function' ? obtenerProductoMaestro(x.cod) : inv[x.cod];
                        const codM = String(m?.id || m?.cod || x.cod);
                        deltasPorCodigo[codM] = (deltasPorCodigo[codM] || 0) + cantC;
                        if (String(x.cod) !== codM) deltasPorCodigo[String(x.cod)] = deltasPorCodigo[String(x.cod)] || 0;
                    }
                }

                for (const [codSync, deltaSumar] of Object.entries(deltasPorCodigo)) {
                    const pLoc = inv[codSync];
                    if (!pLoc) continue;
                    try {
                        const codEsc = codSync.replace(/"/g, '\\"');
                        const filtro = miNegocioId ? `negocio_id="${miNegocioId}" && doc_id="${codEsc}"` : `doc_id="${codEsc}"`;
                        const pNube = await pb.collection("inventario").getFirstListItem(filtro, { requestKey: null }).catch(() => null);

                        if (pNube && pNube.data) {
                            if (!pNube.data.stock || typeof pNube.data.stock !== 'object') pNube.data.stock = {};
                            if (deltaSumar > 0) {
                                pNube.data.stock[suc] = parseFloat(((parseFloat(pNube.data.stock[suc]) || 0) + deltaSumar).toFixed(3));
                            }
                            if (pLoc.cos !== undefined) pNube.data.cos = pLoc.cos;
                            if (pLoc.cos_promedio !== undefined) pNube.data.cos_promedio = pLoc.cos_promedio;
                            if (pLoc.iva !== undefined) pNube.data.iva = pLoc.iva;
                            if (pLoc.pv !== undefined) pNube.data.pv = pLoc.pv;
                            if (pLoc.pre_sucursales) pNube.data.pre_sucursales = pLoc.pre_sucursales;
                            pNube.data.updatedAt = Date.now();

                            const dataLimpia = typeof limpiarProductoParaNube === 'function' ? limpiarProductoParaNube(pNube.data) : pNube.data;
                            await pb.collection("inventario").update(pNube.id, { data: dataLimpia, negocio_id: miNegocioId }, { requestKey: null });

                            if (deltaSumar > 0) pLoc.stock[suc] = pNube.data.stock[suc];
                            pLoc.pb_id = pNube.id;
                            pLoc.sync_pendiente = false;
                        } else {
                            const { pb_id, sync_pendiente, ...resto } = pLoc;
                            const dataNueva = typeof limpiarProductoParaNube === 'function' ? limpiarProductoParaNube(resto) : resto;
                            const creado = await pb.collection("inventario").create({ doc_id: codSync, data: dataNueva, negocio_id: miNegocioId }, { requestKey: null });
                            pLoc.pb_id = creado.id;
                            pLoc.sync_pendiente = false;
                        }
                        if (window.dbLocal && dbLocal.productos) await dbLocal.productos.put(pLoc).catch(() => {});
                        try { localStorage.setItem("pos_precision_v6", JSON.stringify(inv)); } catch (_) {}
                    } catch (e) {
                        console.warn(`⚠️ Stock de ${codSync} quedó pendiente para subir:`, e);
                    }
                }

                // C. Subir ticket de compra
                try {
                    const { sync_pendiente, ...compraLimpia } = objetoCompra;
                    await pb.collection("compras").create({
                        doc_id: String(idCompra),
                        data: compraLimpia,
                        negocio_id: miNegocioId
                    }, { requestKey: null });
                    objetoCompra.sync_pendiente = false;
                    try { localStorage.setItem("pos_compras_local", JSON.stringify(compras)); } catch (_) {}
                } catch (e) {
                    console.warn("⚠️ Ticket de compra quedó pendiente para subir:", e);
                }

                // D. Subir saldo de proveedor si fue a crédito
                if (idProveedorActualizar && proveedores[idProveedorActualizar]) {
                    try {
                        const filtroProv = miNegocioId
                            ? `doc_id="${idProveedorActualizar}" && negocio_id="${miNegocioId}"`
                            : `doc_id="${idProveedorActualizar}"`;
                        const pvNube = await pb.collection("proveedores").getFirstListItem(filtroProv, { requestKey: null }).catch(() => null);
                        if (pvNube) {
                            await pb.collection("proveedores").update(pvNube.id, { data: proveedores[idProveedorActualizar], negocio_id: miNegocioId }, { requestKey: null });
                        } else {
                            await pb.collection("proveedores").create({ doc_id: idProveedorActualizar, data: proveedores[idProveedorActualizar], negocio_id: miNegocioId }, { requestKey: null });
                        }
                        proveedores[idProveedorActualizar].sync_pendiente = false;
                        try { localStorage.setItem("pos_proveedores_v1", JSON.stringify(proveedores)); } catch (_) {}
                    } catch (e) {}
                }
            })();
        }
    } finally {
        if (typeof window.eliminarCompraPausadaActual === 'function') {
            window.eliminarCompraPausadaActual();
        }
        window._guardandoCompraActiva = false;
    }
};
// ==========================================
// ✏️ AJUSTE MANUAL DE STOCK
// ==========================================

window.guardarAjusteStock = async function() {
    // 🛑 CANDADO ANTI-DOBLE CLIC (Evita que se envíe 2 veces si hacen clic rápido)
    if (window.guardandoAjusteEnProceso) return; 
    window.guardandoAjusteEnProceso = true;

    try {
        let nuevoStock = parseFloat(document.getElementById('ajuste_nuevo_stock').value);
        let pin = document.getElementById('ajuste_admin_pin').value;
        
        if (isNaN(nuevoStock) || nuevoStock < 0) {
            alert("⚠️ Cantidad inválida.");
            return;
        }

        // 👇 true por defecto; false si el cliente desactivó el PIN en Ajuste Manual de Stock
        const pedirPin = !puedeAjustarSinPin();
        const pinValido = !pedirPin || (usuariosData["Admin"] && usuariosData["Admin"].pin === pin);
        
        if (pinValido) {
            let pO = inv[codAjusteStock] || {};
            let codMaestro = (pO.grupo && inv[pO.grupo]) ? pO.grupo : codAjusteStock;
            let pMaestro = inv[codMaestro] || pO;

            let stockAntesReal = 0;
            if (pMaestro.stock && typeof pMaestro.stock === 'object') {
                stockAntesReal = parseFloat(pMaestro.stock[sucursalActual]) || 0;
            } else {
                stockAntesReal = parseFloat(pMaestro.stock) || parseFloat(pMaestro.existencia) || parseFloat(pMaestro.can) || 0;
            }

            let stockDespuesReal = parseFloat(nuevoStock.toFixed(3));
            let diferencia = parseFloat((stockDespuesReal - stockAntesReal).toFixed(3));

            if (typeof pMaestro.stock !== 'object' || pMaestro.stock === null) {
                pMaestro.stock = {};
            }
            
            // 1. Ajuste en la memoria local (Esto se guarda sí o sí)
            pMaestro.stock[sucursalActual] = stockDespuesReal;
            try { localStorage.setItem("pos_precision_v6", JSON.stringify(inv)); } catch (e) { }

            let guardadoExitoso = false;

            // 🌟 ESCUDO ANTI-DUPLICADOS (Buscador inteligente en PocketBase)
            if (typeof pb !== 'undefined' && navigator.onLine) {
                try {
                    let idBuscar = String(codMaestro);
                    let negId = (pb.authStore?.record?.negocio_id || pb.authStore?.model?.negocio_id)
                        || localStorage.getItem('pos_negocio_id_saas') || '';

                    let filtro = negId
                        ? `(id="${idBuscar}" || doc_id="${idBuscar}") && negocio_id="${negId}"`
                        : `(id="${idBuscar}" || doc_id="${idBuscar}")`;

                    let pNube = await pb.collection('inventario').getFirstListItem(filtro, { requestKey: null });

                    let dataActualizada = { ...(pNube.data || {}) };
                    if (!dataActualizada.stock || typeof dataActualizada.stock !== 'object') dataActualizada.stock = {};
                    dataActualizada.stock[sucursalActual] = stockDespuesReal;
                    dataActualizada.updatedAt = Date.now();

                    await pb.collection('inventario').update(pNube.id, { data: dataActualizada }, { requestKey: null });
                    guardadoExitoso = true;
                } catch (errPb) {
                    console.warn("PocketBase no localizó el código. Pasando a sistema secundario...", errPb);
                }
            }

            // INTENTO 2: Sistema original db (Solo usamos .set para evitar el error de .get)
            if (!guardadoExitoso && typeof db !== 'undefined') {
                try {
                    await db.collection("inventario").doc(String(codMaestro)).set(pMaestro);
                    guardadoExitoso = true;
                } catch (errFb) {
                    console.error("Error en base de datos secundaria:", errFb);
                }
            }

            // FIN DEL PROCESO
            if (guardadoExitoso) {
                if (typeof registrarEnKardex === 'function') {
                    registrarEnKardex(codAjusteStock, pO.nom, "AJUSTE", diferencia, pO.pv || 0, pO.cos || 0, stockAntesReal, stockDespuesReal);
                }
                document.getElementById('modalAjusteStock').style.display = 'none';
                alert("✅ Stock ajustado y guardado correctamente.");
            } else {
                document.getElementById('modalAjusteStock').style.display = 'none';
                alert("⚠️ Stock guardado localmente (La nube no respondió o estás offline).");
            }
            
            if (typeof renderTablaInventario === 'function') renderTablaInventario();
            if (typeof renderI === 'function') renderI(); 
           if (typeof enfocarBuscadorInventario === 'function') enfocarBuscadorInventario();

        } else {
            alert("❌ PIN Incorrecto.");
            document.getElementById('ajuste_admin_pin').value = '';
            document.getElementById('ajuste_admin_pin').focus();
        }
    } finally {
        // 🔓 ABRIMOS EL CANDADO SIEMPRE AL FINAL (incluso si hubo un error)
        window.guardandoAjusteEnProceso = false;
    }
};

// =========================================================
// 1. PAUSAR COMPRA (CON ENVOLTORIO "DATA" PARA POCKETBASE)
// =========================================================
async function pausarCompraActual() {
    if (!carC || carC.length === 0) return alert("❌ Lista vacía.");
    
    let prov = document.getElementById('c_proveedor') ? document.getElementById('c_proveedor').value : '';
    let n = prompt("Nombre o Referencia de la compra pausada:", prov || "Compra " + (comprasPausadas.length + 1));
    if (!n) return;

    let idUnico = window.idCompraPausadaActual ? String(window.idCompraPausadaActual) : generarIdPB();
    let horaPausa = new Date().toLocaleTimeString('es-MX', { hour12: true, hour: '2-digit', minute: '2-digit', second: '2-digit' });

    // Este es el objeto que usa tu navegador localmente
    let nuevaPausada = { 
        id: idUnico, 
        nom: n.trim(), 
        hora: horaPausa,
        proveedor: prov,
        carrito: [...carC], 
        sucursal: typeof sucursalActual !== 'undefined' ? sucursalActual : "Matriz"
    };

    // Actualización local
    let idx = comprasPausadas.findIndex(p => p.id === idUnico);
    if(idx !== -1) {
        comprasPausadas[idx] = nuevaPausada; 
    } else {
        comprasPausadas.push(nuevaPausada); 
    }
    localStorage.setItem('pos_compras_pausadas', JSON.stringify(comprasPausadas));

    // 📦 EL PARCHE CLAVE: El envoltorio que exige tu colección de PocketBase
    let payloadNube = {
        id: idUnico,
        doc_id: idUnico,
        data: nuevaPausada
    };

    // ☁️ UPSERT A LA NUBE
    if (typeof pb !== 'undefined' && navigator.onLine) {
        try {
            await pb.collection("compras_pausadas").update(idUnico, payloadNube, { requestKey: null });
        } catch (err) {
            pb.collection("compras_pausadas").create(payloadNube, { requestKey: null }).catch(e => console.warn("Falla nube:", e));
        }
    }

    carC = []; 
    window.idCompraPausadaActual = null;
    
    if(document.getElementById('c_proveedor')) document.getElementById('c_proveedor').value = ''; 
    renderC(); 
    if (typeof actualizarBadgeComprasPausadas === 'function') actualizarBadgeComprasPausadas();
}

// =========================================================
// 2. ABRIR / RETOMAR COMPRA (SIN BORRARLA PREMATURAMENTE)
// =========================================================
// =========================================================
// 📋 ABRIR Y RETOMAR COMPRAS PAUSADAS (VÍA MODAL HTML)
// =========================================================

window.abrirComprasPausadas = function() {
    let pausadasLocal = comprasPausadas.filter(cp => !cp.sucursal || cp.sucursal === sucursalActual);
    let contenedor = document.getElementById('listaComprasPausadas');
    let modal = document.getElementById('modalComprasPausadas');
    
    if (!contenedor || !modal) return;
    contenedor.innerHTML = ''; // Limpiamos la lista anterior
    
    if (pausadasLocal.length === 0) {
        contenedor.innerHTML = '<p style="text-align:center; color:#666; margin:20px 0;">No tienes compras en pausa actualmente.</p>';
        modal.style.display = 'flex';
        return;
    }
    
    // Dibujamos cada compra pausada como una tarjeta
    pausadasLocal.forEach(cp => {
        let total = cp.carrito.reduce((acc, x) => acc + ((x.can * x.cos) * (1 - (x.desc||0)/100)), 0); 
        let nombreDisplay = cp.nom || cp.proveedor || 'Sin referencia';
        
        let div = document.createElement('div');
        div.style.cssText = "background:#f8f9fa; border:1px solid #dee2e6; padding:12px; border-radius:6px; display:flex; justify-content:space-between; align-items:center;";
        
        div.innerHTML = `
            <div>
                <strong style="color:#0056b3; font-size:15px;">${nombreDisplay}</strong><br>
                <span style="font-size:13px; color:#555;">🕒 ${cp.hora} | 📦 ${cp.carrito.length} items</span>
            </div>
            <div style="text-align:right;">
                <strong style="color:#28a745; font-size:16px;">$${total.toFixed(2)}</strong><br>
                <button onclick="window.retomarCompra('${cp.id}')" style="background:#17a2b8; color:white; border:none; padding:6px 12px; border-radius:4px; font-weight:bold; cursor:pointer; margin-top:5px; font-size:12px; box-shadow:0 2px 4px rgba(0,0,0,0.1);">▶ Reanudar</button>
            </div>
        `;
        contenedor.appendChild(div);
    });
    
    modal.style.display = 'flex';
};

window.retomarCompra = function(idBuscar) {
    let idStr = String(idBuscar);
    let idx = comprasPausadas.findIndex(p => String(p.id) === idStr);
    if (idx === -1) return;
    
    if (carC.length > 0 && !confirm("⚠️ Tienes productos en la lista actual. Se borrarán y reemplazarán por la compra pausada. ¿Continuar?")) return;
    
    let compraRestaurada = comprasPausadas[idx]; 
    
    // Cargamos los datos al sistema
    carC = [...compraRestaurada.carrito];
    if (document.getElementById('c_proveedor') && compraRestaurada.proveedor) {
        document.getElementById('c_proveedor').value = compraRestaurada.proveedor;
    }
    
    // Retenemos el ID en memoria
    window.idCompraPausadaActual = compraRestaurada.id;
    
    if (typeof renderC === 'function') renderC();
    if (typeof actualizarBadgeComprasPausadas === 'function') actualizarBadgeComprasPausadas();
    
    // Cerramos el modal automáticamente
    let modal = document.getElementById('modalComprasPausadas');
    if (modal) modal.style.display = 'none';
};
// =========================================================
// 3. ELIMINAR COMPRA PAUSADA AL VACIAR O FINALIZAR
// =========================================================
window.eliminarCompraPausadaActual = async function() {
    // Si no estábamos trabajando sobre una compra pausada, no hacemos nada
    if (!window.idCompraPausadaActual) return; 

    let idTarget = String(window.idCompraPausadaActual);

    // 1. Borrar de la memoria local
    let i = comprasPausadas.findIndex(p => String(p.id) === idTarget || String(p.doc_id) === idTarget);
    if (i !== -1) {
        comprasPausadas.splice(i, 1);
        localStorage.setItem("pos_compras_pausadas", JSON.stringify(comprasPausadas));
    }

    // 2. Borrar de la nube (PocketBase) de forma definitiva
    if (typeof pb !== 'undefined' && navigator.onLine) {
        try {
            // Reemplazamos temporalmente con datos fantasma antes de borrar para forzar la sincronización de otros dispositivos
            let payloadFantasma = { data: { nom: 'FANTASMA', carrito: [] } };
            await pb.collection("compras_pausadas").update(idTarget, payloadFantasma, { requestKey: null });
            await pb.collection("compras_pausadas").delete(idTarget, { requestKey: null });
        } catch (err) {
            pb.collection("compras_pausadas").delete(idTarget, { requestKey: null }).catch(() => {});
        }
    }

    // 3. Reiniciar la variable y actualizar el contador visual
    window.idCompraPausadaActual = null;
    if (typeof actualizarBadgeComprasPausadas === 'function') {
        actualizarBadgeComprasPausadas();
    }
};
function cancelarCompra() {
    carC = [];
    if(document.getElementById('c_proveedor')) document.getElementById('c_proveedor').value = '';
    renderC();
    
    // ✨ INYECTAR AQUÍ:
    window.eliminarCompraPausadaActual(); 
}
// ====================================================================
// === CALCULADORA DE COMPRA POR CAJA / LOTE 📦 ===
// ====================================================================

// ====================================================================
// === CALCULADORA DE COMPRA POR CAJA / LOTE 📦 ===
// ====================================================================

// ====================================================================
// === CALCULADORA DE COMPRA POR CAJA / LOTE 📦 ===
// ====================================================================

window.abrirCalculadoraCajaGlobal = function() {
    try {
        document.getElementById('caja_codigo').value = ''; 
        document.getElementById('caja_nombre_prod').innerText = '';
        document.getElementById('caja_cantidad').value = '1'; 
        document.getElementById('caja_costo_total').value = '';
        document.getElementById('caja_piezas').value = ''; 
        document.getElementById('caja_impuesto').value = '0';
        
        let descInput = document.getElementById('caja_desc');
        if(descInput) descInput.value = '0';
        
        document.getElementById('caja_pv').value = ''; 
        document.getElementById('caja_gan').value = '30';
        document.getElementById('lbl_caja_total_piezas').innerText = '0'; 
        document.getElementById('lbl_caja_costo_base').innerText = '$0.00'; 
        document.getElementById('lbl_caja_costo_real').innerText = '$0.00';
        
        document.getElementById('modalCaja').style.display = 'block'; 
        setTimeout(() => document.getElementById('caja_codigo').focus(), 100); 
    } catch(e) {
        console.error("Error al abrir calculadora vacía:", e);
    }
};

window.buscarProdCaja = function() {
    let cod = document.getElementById('caja_codigo').value.trim();
    if(inv[cod]) { 
        document.getElementById('caja_nombre_prod').innerText = "✅ " + inv[cod].nom; 
        document.getElementById('caja_impuesto').value = inv[cod].iva || 0;
        document.getElementById('caja_pv').value = parseFloat(inv[cod].pv || 0).toFixed(2);
        document.getElementById('caja_gan').value = inv[cod].gan || 30;
        
        document.getElementById('caja_cantidad').focus(); 
        document.getElementById('caja_cantidad').select(); 
    } 
    else document.getElementById('caja_nombre_prod').innerText = "❌ Producto no encontrado";
};

window.seleccionarProductoCaja = function(codigo, nombre, piezas, impuesto) {
    let p = inv[codigo] || {}; 
    
    document.getElementById('caja_codigo').value = codigo;
    document.getElementById('caja_nombre_prod').innerText = "✅ " + nombre;
    document.getElementById('caja_piezas').value = piezas;
    document.getElementById('caja_impuesto').value = impuesto;
    document.getElementById('caja_sugerencias').style.display = 'none';
    
    document.getElementById('caja_pv').value = parseFloat(p.pv || 0).toFixed(2);
    document.getElementById('caja_gan').value = p.gan || 30;
    
    document.getElementById('caja_cantidad').focus();
    document.getElementById('caja_cantidad').select();
    
    window.calcularCaja();
};

window.recalcCajaVentaDesdeGanancia = function() {
    let costoRealUnidad = parseFloat(document.getElementById('lbl_caja_costo_real').innerText.replace('$','')) || 0;
    let gan = parseFloat(document.getElementById('caja_gan').value) || 0;
    let pv = costoRealUnidad * (1 + (gan / 100));
    document.getElementById('caja_pv').value = (Math.round(pv * 2) / 2).toFixed(2); 
};

window.recalcCajaGananciaDesdeVenta = function() {
    let costoRealUnidad = parseFloat(document.getElementById('lbl_caja_costo_real').innerText.replace('$','')) || 0;
    let pv = parseFloat(document.getElementById('caja_pv').value) || 0;
    if(costoRealUnidad > 0) {
        document.getElementById('caja_gan').value = (((pv / costoRealUnidad) - 1) * 100).toFixed(2);
    }
};

window.calcularCaja = function() {
    let cantCajas = parseFloat(document.getElementById('caja_cantidad').value) || 1; 
    let costoUnaCaja = parseFloat(document.getElementById('caja_costo_total').value) || 0;
    let piezasPorCaja = parseFloat(document.getElementById('caja_piezas').value) || 1; 
    let impuesto = parseFloat(document.getElementById('caja_impuesto').value) || 0;
    
    let descInput = document.getElementById('caja_desc');
    let descuento = descInput ? (parseFloat(descInput.value) || 0) : 0; 
    
    if (piezasPorCaja <= 0) piezasPorCaja = 1;
    let piezasTotales = cantCajas * piezasPorCaja; 
    
    let costoCajaConDesc = costoUnaCaja * (1 - (descuento / 100));
    let costoBasePuro = costoUnaCaja / piezasPorCaja; 
    let costoRealUnidad = (costoCajaConDesc / piezasPorCaja) * (1 + (impuesto / 100)); 
    
    document.getElementById('lbl_caja_total_piezas').innerText = piezasTotales; 
    document.getElementById('lbl_caja_costo_base').innerText = '$' + costoBasePuro.toFixed(2); 
    document.getElementById('lbl_caja_costo_real').innerText = '$' + costoRealUnidad.toFixed(2);

    window.recalcCajaGananciaDesdeVenta();
};

window.agregarCajaACarrito = function() {
    let cod = document.getElementById('caja_codigo').value.trim(); 
    if(!inv[cod]) return alert("⚠️ Código no válido.");
    
    let cantCajas = parseFloat(document.getElementById('caja_cantidad').value) || 1; 
    let costoUnaCaja = parseFloat(document.getElementById('caja_costo_total').value) || 0;
    let piezasPorCaja = parseFloat(document.getElementById('caja_piezas').value) || 1; 
    let impuesto = parseFloat(document.getElementById('caja_impuesto').value) || 0;
    
    let descInput = document.getElementById('caja_desc');
    let descuento = descInput ? (parseFloat(descInput.value) || 0) : 0; 
    
    let precioVenta = parseFloat(document.getElementById('caja_pv').value) || 0;
    let gananciaNueva = parseFloat(document.getElementById('caja_gan').value) || 0;

    let piezasTotales = cantCajas * piezasPorCaja; 
    let costoBaseUnidadPura = (costoUnaCaja / piezasPorCaja); 
    let costoRealUnidadPura = costoBaseUnidadPura * (1 + (impuesto / 100));
    
    let itemIndex = carC.findIndex(x => x.cod === cod);
    
    if (itemIndex > -1) { 
        carC[itemIndex].can += piezasTotales; 
        carC[itemIndex].cos = parseFloat(costoRealUnidadPura.toFixed(2)); 
        carC[itemIndex].cos_base = parseFloat(costoBaseUnidadPura.toFixed(2)); 
        carC[itemIndex].iva = impuesto; 
        carC[itemIndex].desc = descuento; 
        carC[itemIndex].pre = precioVenta; 
    } else { 
        carC.push({ 
            cod: cod, nom: inv[cod].nom, can: piezasTotales, 
            cos: parseFloat(costoRealUnidadPura.toFixed(2)), cos_base: parseFloat(costoBaseUnidadPura.toFixed(2)), 
            iva: impuesto, desc: descuento, pre: precioVenta, solo_sucursal: false 
        }); 
    }
    
    inv[cod].gan = gananciaNueva;

    renderC(); 
    window.cerrarCaja();
};

window.cerrarCaja = function() { 
    document.getElementById('modalCaja').style.display = 'none'; 
    let i = document.getElementById('c_cod'); 
    if(i) { i.value=''; i.focus(); } 
};

window.abrirCalculadoraCaja = function(index) { 
    try {
        let item = carC[index]; 
        if (!item) return alert("❌ Error: No se encontró el producto en esa fila.");

        window.abrirCalculadoraCajaGlobal(); 
        
        let inputCod = document.getElementById('caja_codigo');
        if (inputCod) {
            inputCod.value = item.cod; 
            
            let p = inv[item.cod] || {};
            let nombreProd = document.getElementById('caja_nombre_prod');
            if (nombreProd) nombreProd.innerText = "✅ " + (item.nom || p.nom || "Producto");
            
            let imp = document.getElementById('caja_impuesto');
            if (imp) imp.value = item.iva !== undefined ? item.iva : (p.iva || 0);
            
            let pv = document.getElementById('caja_pv');
            if (pv) pv.value = item.pre !== undefined ? parseFloat(item.pre).toFixed(2) : parseFloat(p.pv || 0).toFixed(2);
            
            let gan = document.getElementById('caja_gan');
            if (gan) gan.value = p.gan || 30;
            
            let desc = document.getElementById('caja_desc');
            if (desc) desc.value = item.desc || 0;
            
            let inputCant = document.getElementById('caja_cantidad');
            if (inputCant) {
                inputCant.focus();
                inputCant.select();
            }
            
            window.calcularCaja();
        }
    } catch (err) {
        console.error("Error al abrir calculadora desde fila:", err);
    }
};
// ====================================================================
// === KITS Y PROMOCIONES ===
// ====================================================================
function addCompToKit() { let c = document.getElementById('k_comp_cod').value; let q = parseFloat(document.getElementById('k_comp_can').value); if(!inv[c] || inv[c].tipo === 'kit') return alert("Inválido."); carK.push({cod: c, nom: inv[c].nom, can: q}); renderK(); document.getElementById('k_comp_cod').value = ''; }
function renderK() { document.getElementById('k_comp_lista').innerHTML = carK.map((x,i) => `<tr><td>${x.nom}</td><td>${x.can}</td><td><button style="background:var(--danger); color:white; border:none; padding:5px 10px; border-radius:5px;" onclick="carK.splice(${i},1);renderK()">✕</button></td></tr>`).join(''); }
function guardarKit() { 
    let c = document.getElementById('k_cod').value.trim(); let n = document.getElementById('k_nom').value.trim(); let pv = parseFloat(document.getElementById('k_pv').value) || 0; let tipoCreacion = document.getElementById('k_tipo_creacion') ? document.getElementById('k_tipo_creacion').value : 'kit';
    if(!c || !n || carK.length === 0) return alert("Faltan datos."); 
    inv[c] = { nom: n, tipo: tipoCreacion, dep: tipoCreacion === 'kit' ? 'Kits' : 'Grupos', pv: pv, pm: pv, cos: 0, comp: [...carK], stock: {}, sold_without_stock: {} }; 
    if (tipoCreacion === 'grupo') { carK.forEach(hijo => { if (inv[hijo.cod]) { inv[hijo.cod].grupo = c; if(typeof db !== 'undefined') db.collection("inventario").doc(hijo.cod).set(inv[hijo.cod]); } }); }
    localStorage.setItem("pos_precision_v6", JSON.stringify(inv)); if(typeof db !== 'undefined') db.collection("inventario").doc(c).set(inv[c]);
    alert(`✅ Guardado.`); carK = []; renderK(); renderI(); document.getElementById('k_cod').value=''; document.getElementById('k_nom').value=''; document.getElementById('k_pv').value=''; 
}

function verificarProdPromo() { let cod = document.getElementById('pr_cod').value; document.getElementById('pr_nom').value = inv[cod] ? inv[cod].nom : "No Encontrado"; }
function togglePromoCampos() { let t = document.getElementById('pr_tipo').value; if(t === 'nxm') { document.getElementById('div_pr_n').style.display = 'block'; document.getElementById('div_pr_m').style.display = 'block'; document.getElementById('div_pr_desc').style.display = 'none'; } else { document.getElementById('div_pr_n').style.display = 'none'; document.getElementById('div_pr_m').style.display = 'none'; document.getElementById('div_pr_desc').style.display = 'block'; } }
let promoEditandoId = null; // 🛡️ Memoria para saber si estamos editando

// ====================================================================
// 💾 GUARDAR / ACTUALIZAR PROMOCIONES (BÚSQUEDA INVENCIBLE)
// ====================================================================

async function guardarPromo() { 
    let cod = document.getElementById('pr_cod').value; 
    if(!inv[cod]) return alert("Inválido"); 
    
    // Convertimos TODO a Texto (String) obligatoriamente para evitar falsos duplicados
    let idPromo = promoEditandoId ? String(promoEditandoId) : String(Date.now()); 
    
    let promo = { 
        id: idPromo, 
        cod: String(cod), 
        tipo: document.getElementById('pr_tipo').value, 
        sucursal: document.getElementById('pr_sucursal').value, 
        fecha_ini: document.getElementById('pr_ini').value, 
        fecha_fin: document.getElementById('pr_fin').value, 
        limite: parseInt(document.getElementById('pr_limite').value) || 0, 
        usadas: promoEditandoId ? (promociones.find(p => String(p.id) === String(idPromo))?.usadas || 0) : 0 
    }; 
    
    if(promo.tipo === 'nxm') { 
        promo.n = parseInt(document.getElementById('pr_n').value); 
        promo.m = parseInt(document.getElementById('pr_m').value); 
        if(promo.n <= promo.m) return alert("N > M"); 
    } else { 
        promo.desc = parseFloat(document.getElementById('pr_desc').value); 
        if(promo.desc <= 0 || promo.desc > 100) return alert("Inválido"); 
    } 
    
    // 1. ACTUALIZACIÓN LOCAL SEGURA
    if (promoEditandoId) {
        let idx = promociones.findIndex(p => String(p.id) === String(promoEditandoId));
        if(idx > -1) {
            promociones[idx] = promo; // Sobreescribe la original
        } else {
            promociones.push(promo); 
        }
    } else {
        promociones.push(promo); 
    }
    
    localStorage.setItem("pos_promociones_v8", JSON.stringify(promociones)); 
    
    // 2. 🚀 ACTUALIZACIÓN EN LA NUBE SEGURA (INVENCIBLE)
    if (typeof pb !== 'undefined' && navigator.onLine) {
        try {
            let miNegocioId = pb.authStore.model ? pb.authStore.model.negocio_id : localStorage.getItem('pos_negocio_id_saas');
            
            if (promoEditandoId) {
                // Descargamos la lista ligera para buscar sin las restricciones de PocketBase
                let todasLasPromos = await pb.collection("promociones").getFullList({ requestKey: null }).catch(() => []);
                let record = todasLasPromos.find(r => 
                    r.id === String(idPromo) || 
                    String(r.doc_id) === String(idPromo) || 
                    (r.data && String(r.data.id) === String(idPromo))
                );
                
                if (record) {
                    // Si existe el original en la nube, lo actualizamos usando su ID nativo
                    await pb.collection("promociones").update(record.id, { data: promo }, { requestKey: null });
                } else {
                    // Solo si de verdad se borró de la nube, la recreamos
                    await pb.collection("promociones").create({ doc_id: String(idPromo), data: promo, negocio_id: miNegocioId }, { requestKey: null });
                }
            } else {
                // Es una promoción totalmente nueva
                await pb.collection("promociones").create({ doc_id: String(idPromo), data: promo, negocio_id: miNegocioId }, { requestKey: null });
            }
        } catch(e) {
            console.error("Error al guardar promoción en la nube:", e);
        }
    }
    
    document.getElementById('pr_cod').value = ''; 
    document.getElementById('pr_nom').value = ''; 
    let msg = promoEditandoId ? "✅ Promoción actualizada correctamente." : "✅ Promoción creada exitosamente.";
    promoEditandoId = null; // Soltamos la memoria
    
    if (typeof renderPromos === 'function') renderPromos(); 
    alert(msg); 
}
window.guardarPromo = guardarPromo;

function editarPromo(index) {
    let p = promociones[index];
    if(!p) return;
    promoEditandoId = p.id;
    document.getElementById('pr_cod').value = p.cod;
    document.getElementById('pr_nom').value = inv[p.cod] ? inv[p.cod].nom : "Desconocido";
    document.getElementById('pr_sucursal').value = p.sucursal || 'Todas';
    document.getElementById('pr_tipo').value = p.tipo;
    document.getElementById('pr_ini').value = p.fecha_ini || '';
    document.getElementById('pr_fin').value = p.fecha_fin || '';
    document.getElementById('pr_limite').value = p.limite || 0;
    
    if (p.tipo === 'nxm') {
        document.getElementById('pr_n').value = p.n || 1;
        document.getElementById('pr_m').value = p.m || 1;
    } else {
        document.getElementById('pr_desc').value = p.desc || 0;
    }
    togglePromoCampos();
    document.getElementById('pr_cod').focus();
    window.scrollTo({ top: 0, behavior: 'smooth' }); // Sube la pantalla para que veas el formulario
}

function renderPromos() { 
    let hoy = getFechaLocal(); 
    let txtBusqueda = document.getElementById('buscar_promo') ? document.getElementById('buscar_promo').value.toLowerCase().trim() : '';

    let promosFiltradas = promociones.map((p, index) => ({ ...p, originalIndex: index }))
        .filter(p => p.sucursal === 'Todas' || p.sucursal === sucursalActual || (!p.sucursal && sucursalActual === 'Matriz'))
        .filter(p => {
            if (txtBusqueda === '') return true;
            let nombreProd = inv[p.cod] ? inv[p.cod].nom.toLowerCase() : '';
            return p.cod.toLowerCase().includes(txtBusqueda) || nombreProd.includes(txtBusqueda);
        });

    let html = promosFiltradas.map(p => { 
        let nombre = inv[p.cod] ? inv[p.cod].nom : 'Desconocido'; 
        let tipo = p.tipo === 'nxm' ? `Lleva ${p.n} Paga ${p.m}` : `-${p.desc}% OFF`; 
        let limiteStr = p.limite === 0 ? `Ilimitado (${p.usadas})` : `${p.usadas} / ${p.limite}`; 
        let estado = "Activa"; let colorEst = "var(--s)"; 
        
        if(p.fecha_ini && hoy < p.fecha_ini) { estado = "Programada"; colorEst = "var(--p)"; } 
        else if(p.fecha_fin && hoy > p.fecha_fin) { estado = "Expirada"; colorEst = "var(--danger)"; } 
        else if(p.limite > 0 && p.usadas >= p.limite) { estado = "Agotada"; colorEst = "var(--danger)"; } 
        
        return `<tr>
            <td><b>${nombre}</b><br><small>${p.cod}</small></td>
            <td><b>${p.sucursal || 'Todas'}</b></td>
            <td><span class="badge-kit" style="background:var(--promo)">${tipo}</span></td>
            <td>${p.fecha_ini||'---'} al ${p.fecha_fin||'---'}</td>
            <td>${limiteStr}</td>
            <td><b style="color:${colorEst}">${estado}</b></td>
            <td>
                <button style="background:var(--p); color:white; border:none; padding:5px 10px; border-radius:5px; cursor:pointer; margin-right:5px;" onclick="editarPromo(${p.originalIndex})" title="Editar">✏️</button>
                <button style="background:var(--danger); color:white; border:none; padding:5px 10px; border-radius:5px; cursor:pointer;" onclick="eliminarPromo(${p.originalIndex})" title="Eliminar Promoción">✕</button>
            </td>
        </tr>`; 
    }).join('');
    
    if(document.getElementById('pr_lista')) document.getElementById('pr_lista').innerHTML = html || `<tr><td colspan="7" style="text-align:center;">No se encontraron promociones.</td></tr>`; 
}
// ====================================================================
// 🗑️ ELIMINAR PROMOCIONES (CON PAPELERA OFFLINE)
// ====================================================================

async function eliminarPromo(index) {
    if(!confirm("¿Seguro que deseas eliminar esta promoción de forma permanente?")) return;

    let promoAEliminar = promociones[index];
    // Identificador único (Soporta doc_id, id o cod)
    let idABorrar = promoAEliminar.doc_id || promoAEliminar.id || promoAEliminar.cod;

    // 1. Guardar en la "Papelera Offline" por si falla el internet
    let papelera = JSON.parse(localStorage.getItem('pos_promos_borrar_offline') || '[]');
    if (idABorrar && !papelera.includes(idABorrar)) {
        papelera.push(idABorrar);
        localStorage.setItem('pos_promos_borrar_offline', JSON.stringify(papelera));
    }

    // 2. Borrado visual instantáneo de tu computadora
    promociones.splice(index, 1);
    localStorage.setItem("pos_promociones_v8", JSON.stringify(promociones));
    if (typeof renderPromos === 'function') renderPromos();

    // 3. Intentar sincronizar el borrado con la nube inmediatamente
    if (typeof procesarBorradosPromos === 'function') procesarBorradosPromos();
}
window.eliminarPromo = eliminarPromo;


// 🚀 SINCRONIZADOR DE LA PAPELERA (Búsqueda Extrema)
async function procesarBorradosPromos() {
    if (typeof pb === 'undefined' || !navigator.onLine) return;

    let papelera = JSON.parse(localStorage.getItem('pos_promos_borrar_offline') || '[]');
    if (papelera.length === 0) return;

    let pendientesRestantes = [...papelera];

    for (let id of papelera) {
        try {
            // 🔍 Búsqueda total: ID nativo, doc_id, data.id, o código de barras (data.cod)
            let filtro = `id="${id}" || doc_id="${id}" || data.id="${id}" || data.id=${id} || data.cod="${id}"`;
            let record = await pb.collection("promociones").getFirstListItem(filtro, { requestKey: null }).catch(() => null);
            
            if (record) {
                await pb.collection("promociones").delete(record.id, { requestKey: null });
                console.log(`☁️🗑️ Promoción ${id} destruida en la nube.`);
            } else {
                console.warn(`⚠️ La promoción ${id} no se encontró. Limpiando de la papelera...`);
            }
            
            pendientesRestantes = pendientesRestantes.filter(item => item !== id);
            
        } catch (err) {
            console.error(`❌ Falló el borrado en la nube para la promo ${id}:`, err);
        }
    }
    
    localStorage.setItem('pos_promos_borrar_offline', JSON.stringify(pendientesRestantes));
}
window.procesarBorradosPromos = procesarBorradosPromos;
// ====================================================================
// === CLIENTES Y PROVEEDORES ===
// ====================================================================
function renderClientes() { 
    let html = ''; 
    let count = 0;
    
    let sucActiva = (typeof sucursalActual !== 'undefined' ? sucursalActual : '').toString();
    let sucursalFiltro = sucActiva.replace(/📍/g, '').trim().toLowerCase();

    Object.keys(clientes).forEach(clave => { 
        let c = clientes[clave]; 
        
        let sucCli = c.sucursal ? String(c.sucursal).replace(/📍/g, '').trim() : 'Matriz';
        let sucCliLimpia = sucCli.toLowerCase();

        // 🌟 CONDICIÓN: Aislamiento total por sucursal
        let mostrar = (sucursalFiltro === 'todas' || sucursalFiltro === '' || sucursalFiltro === sucCliLimpia);

        if (mostrar) {
            count++;
            
            // 🌟 TRUCO VISUAL: Mostramos el teléfono limpio (Ej. "1") aunque internamente sea "1_Matriz"
            let telParaMostrar = c.tel || clave.split('_')[0];

            let badgeSucursal = `<br><small style="color:gray; font-size:10px;">📍 ${sucCli}</small>`;
            
            html += `<tr>
                <td>${telParaMostrar}</td>
                <td><b>${c.nom}</b> ${badgeSucursal}</td>
                <td>$${(parseFloat(c.limite)||0).toFixed(2)}</td>
                <td style="color:${c.saldo > 0 ? 'var(--danger)' : '#000'}; font-weight:bold;">$${(parseFloat(c.saldo)||0).toFixed(2)}</td>
                <td>
                    <button title="Ver Estado de Cuenta" style="background:var(--info); color:white; border:none; padding:5px 10px; border-radius:5px; cursor:pointer;" onclick="abrirHistorialCli('${clave}')">📋</button>
                    <button title="Recibir Abono" style="background:var(--s); color:white; border:none; padding:5px 10px; border-radius:5px; cursor:pointer;" onclick="abrirModalAbono('${clave}')">💲</button> 
                    <button title="Editar Cliente" style="background:var(--p); color:white; border:none; padding:5px 10px; border-radius:5px; cursor:pointer;" onclick="editarCliente('${clave}')">✏️</button> 
                    <button title="Eliminar Cliente" style="background:var(--danger); color:white; border:none; padding:5px 10px; border-radius:5px; cursor:pointer;" onclick="abrirModalAuthCli('${clave}')">🗑️</button>
                </td>
            </tr>`; 
        }
    }); 
    
    let tbody = document.getElementById('cli_lista');
    if (tbody) {
        tbody.innerHTML = count > 0 ? html : `<tr><td colspan="5" style="text-align:center; padding:15px; color:gray;">No hay clientes en esta sucursal</td></tr>`; 
    }
    
    if (typeof actualizarSelectClientesCobro === 'function') {
        actualizarSelectClientesCobro();
    }
    // 🌟 AUTO-REFRESCO DEL MODAL DE ESTADO DE CUENTA
    let modalHist = document.getElementById('modalHistorialCli');
    if (modalHist && modalHist.style.display === 'block' && window.clienteActivoHistorial) {
        window.abrirHistorialCli(window.clienteActivoHistorial);
    }
}
function filtrarClientes() { let txt = document.getElementById('buscar_cli').value.toLowerCase(); let trs = document.getElementById('cli_lista').getElementsByTagName('tr'); for(let tr of trs) { if(tr.cells.length > 1) { tr.style.display = (tr.cells[0].innerText.toLowerCase().includes(txt) || tr.cells[1].innerText.toLowerCase().includes(txt)) ? '' : 'none'; } } }
function abrirModalCliente() { document.getElementById('cli_tel').value = ''; document.getElementById('cli_tel').readOnly = false; document.getElementById('cli_nom').value = ''; document.getElementById('cli_limite').value = '1000'; document.getElementById('modalCliente').style.display = 'block'; setTimeout(()=>document.getElementById('cli_tel').focus(), 100); }
function editarCliente(tel) { document.getElementById('cli_tel').value = tel; document.getElementById('cli_tel').readOnly = true; document.getElementById('cli_nom').value = clientes[tel].nom; document.getElementById('cli_limite').value = clientes[tel].limite; document.getElementById('modalCliente').style.display = 'block'; }
function guardarCliente() { 
    let telInput = document.getElementById('cli_tel').value.trim(); 
    let nom = document.getElementById('cli_nom').value.trim(); 
    let lim = parseFloat(document.getElementById('cli_limite').value) || 0; 
    
    if(!telInput || !nom) return alert("⚠️ Faltan datos (Teléfono o Nombre)."); 
    
    // 🛡️ Limpiamos la sucursal
    let sucLimpia = String(sucursalActual || "").replace(/📍/g, '').trim();
    
    // 🌟 MAGIA DE AISLAMIENTO: Creamos un ID único por sucursal (Ej. "1_Matriz")
    let idUnico = telInput + "_" + sucLimpia;
    
    if(!clientes[idUnico]) {
        // Creamos un cliente 100% independiente para esta sucursal
        clientes[idUnico] = { tel: telInput, nom: nom, limite: lim, saldo: 0, sucursal: sucLimpia }; 
    } else { 
        // Actualizamos solo el de esta sucursal
        clientes[idUnico].nom = nom; 
        clientes[idUnico].limite = lim; 
        clientes[idUnico].sucursal = sucLimpia;
        clientes[idUnico].tel = telInput; // Guardamos el número original por si acaso
    } 
    
    // 💾 Guardado
    localStorage.setItem("pos_clientes_v7", JSON.stringify(clientes));

    if (typeof db !== 'undefined') {
        db.collection("clientes").doc(idUnico).set(clientes[idUnico]).then(() => { 
            alert("✅ Cliente guardado de forma independiente en: " + sucLimpia); 
            if(typeof cerrarModales === 'function') cerrarModales(); 
            if(typeof renderClientes === 'function') renderClientes(); 
        }).catch(e => console.log("Error al guardar en la nube:", e)); 
    } else {
        alert("✅ Cliente guardado localmente."); 
        if(typeof cerrarModales === 'function') cerrarModales(); 
        if(typeof renderClientes === 'function') renderClientes();
    }
}
function abrirModalAbono(tel) { telAbonoActual = tel; document.getElementById('abono_nom').innerText = clientes[tel].nom; document.getElementById('abono_deuda').innerText = (clientes[tel].saldo||0).toFixed(2); document.getElementById('abono_monto').value = ''; document.getElementById('modalAbono').style.display = 'block'; setTimeout(()=>document.getElementById('abono_monto').focus(), 100); }
window.confirmarAbono = async function() {
    let telCli = telAbonoActual; 
    
    if (!telCli || !clientes[telCli]) return alert("❌ Cliente no encontrado. Cierra la ventana e intenta de nuevo.");
    
    let c = clientes[telCli];
    let monto = parseFloat(document.getElementById('abono_monto').value) || 0;
    let metodo = document.getElementById('abono_metodo_pago').value;
    
    if (monto <= 0) return alert("❌ Ingresa un monto válido mayor a 0.");
    
    let saldoAnterior = parseFloat(c.saldo) || 0;
    c.saldo = parseFloat(Math.max(0, saldoAnterior - monto).toFixed(2));
    
    let hoy = typeof getFechaLocal === 'function' ? getFechaLocal() : new Date().toISOString().split('T')[0];
    let hora = new Date().toLocaleTimeString();

    if (!c.historial) c.historial = [];
    c.historial.push({
        id_venta: Date.now(), 
        fecha: hoy, 
        hora: hora, 
        tipo: 'Abono', 
        monto: -monto, 
        detalle: `Pago en ${metodo}`
    });

    // Guardado local en memoria
    clientes[telCli] = c;
    try { localStorage.setItem("pos_clientes_v7", JSON.stringify(clientes)); } catch(e){}
    
    // 🚀 ESCUDO ANTI-F5 PARA EL CLIENTE (Guardado en base local)
    if (window.dbLocal && window.dbLocal.clientes) {
        window.dbLocal.clientes.put(c).catch(e => console.warn(e));
    }
    
    if (typeof pb !== 'undefined') {
        (async () => {
            try {
                let cliNube = await pb.collection('clientes').getFirstListItem(`doc_id="${telCli}"`, { requestKey: null });
                if (cliNube && cliNube.id) {
                    await pb.collection('clientes').update(cliNube.id, { data: c }, { requestKey: null });
                }
            } catch (e) { console.warn("Error actualizando cliente en PB:", e); }
        })();
    } else if (typeof db !== 'undefined') {
        try { db.collection("clientes").doc(String(telCli)).set(c); } catch(e) {}
    }

    // Registro del ingreso en caja
    let idMov = Date.now();
    let miNombre = typeof usuarioActual !== 'undefined' ? usuarioActual : 'Cajero';
    let idSesionTurno = (window.sesionCajaActual ? window.sesionCajaActual.id : null);
    let sucMov = String(typeof sucursalActual !== 'undefined' ? sucursalActual : 'Matriz').replace(/📍/g, '').trim();

    let nuevoMov = { 
        id: idMov, 
        doc_id: String(idMov),
        id_sesion_caja: idSesionTurno, 
        fecha: hoy, 
        hora: hora, 
        cajero: miNombre, 
        sucursal: sucMov, 
        tipo: "Ingreso", 
        monto: monto, 
        motivo: `Abono de deuda: ${c.nom} (${metodo})`,
        sync_pendiente: false
    };
    
    window.movimientos = window.movimientos || [];
    window.movimientos.push(nuevoMov); 
    try { localStorage.setItem("pos_movimientos_v1", JSON.stringify(window.movimientos)); } catch(e){}
    
    // 🚀 ESCUDO ANTI-F5 PARA EL MOVIMIENTO DE CAJA (Guardado en base local)
    if (window.dbLocal && window.dbLocal.movimientos) {
        window.dbLocal.movimientos.put(nuevoMov).catch(e => console.warn(e));
    }
    
    // Inyección en el acumulador de caja (sólo si es efectivo)
    if (metodo && metodo.toLowerCase().includes("efectivo")) {
        if (typeof window.actualizarAcumuladorSesion === 'function') {
            window.actualizarAcumuladorSesion('ingreso', monto);
        }
    }

    // Subida del movimiento a PocketBase
    if (typeof pb !== 'undefined' && navigator.onLine) {
        (async () => {
            try {
                await pb.collection('movimientos').create({ doc_id: String(idMov), data: nuevoMov }, { requestKey: null });
            } catch (e) { console.warn("Error guardando movimiento de abono en PB:", e); }
        })();
    } else if (typeof db !== 'undefined') {
        try { db.collection("movimientos").doc(String(idMov)).set(nuevoMov); } catch(e) {}
    }

    document.getElementById('modalAbono').style.display = 'none';
    
    if (typeof renderClientes === 'function') renderClientes();
    if (typeof filtrarClientes === 'function') filtrarClientes(); 
    if (typeof renderCorte === 'function') renderCorte();
    
    alert(`✅ Abono de $${monto.toFixed(2)} registrado.\nNuevo saldo de ${c.nom}: $${c.saldo.toFixed(2)}`);
};
function abrirModalAuthCli(tel) { cliAEliminar = tel; document.getElementById('auth_cli_nom').innerText = clientes[tel].nom; document.getElementById('auth_admin_pin_cli').value = ''; document.getElementById('modalAuthAdminCli').style.display = 'block'; setTimeout(() => document.getElementById('auth_admin_pin_cli').focus(), 100); }
function confirmarEliminacionCli() {
    let pin = document.getElementById('auth_admin_pin_cli').value;
    if (usuariosData["Admin"] && usuariosData["Admin"].pin === pin) {
        if(confirm(`¿Eliminar a ${clientes[cliAEliminar].nom}?`)) {
            db.collection("clientes").doc(cliAEliminar).delete().then(() => { alert("✅ Eliminado"); cerrarModales(); }).catch(e=>console.log(e));
        }
    } else alert("❌ PIN Incorrecto.");
}

function renderProveedores() { 
    let html = ''; 
    let count = 0;

    // 🛡️ Extraemos la sucursal activa de forma segura
    let sucActiva = (typeof sucursalActual !== 'undefined' ? sucursalActual : '').toString();
    let sucursalFiltro = sucActiva.replace(/📍/g, '').trim().toLowerCase();

    if (!typeof proveedores === 'object' || proveedores === null) return;

    Object.keys(proveedores).forEach(nombre => { 
        let p = proveedores[nombre]; 
        
        // Asignamos sucursal o 'Matriz' si es antiguo
        let sucProv = p.sucursal ? String(p.sucursal).replace(/📍/g, '').trim() : 'Matriz'; 
        let sucProvLimpia = sucProv.toLowerCase();

        // Si estamos en 'todas', '' o coincide la sucursal
        let mostrar = (sucursalFiltro === 'todas' || sucursalFiltro === '' || sucursalFiltro === sucProvLimpia);

        if (mostrar) {
            count++; 
            let saldoReal = parseFloat(p.saldo) || 0;
            // Si el saldo es menor a 0.01 se considera PAGADA para evitar decimales infinitos
            let estadoBadge = saldoReal <= 0.01 ? '<span style="background:var(--s); color:white; padding:3px 8px; border-radius:12px; font-size:11px; margin-left:10px;">✅ PAGADA</span>' : '';
            
            html += `<tr>
                <td>
                    <b>${nombre}</b> ${estadoBadge} <br>
                    <small style="color:gray; font-size:10px;">📍 ${sucProv}</small>
                </td>
                <td style="color:${saldoReal > 0.01 ? 'var(--danger)' : '#000'}; font-weight:bold;">$${Math.max(0, saldoReal).toFixed(2)}</td>
                <td>
                    <button style="background:var(--info); color:white; border:none; padding:5px 10px; border-radius:5px; cursor:pointer;" onclick="abrirHistorialProv('${nombre}')">📋</button> 
                    <button style="background:var(--warning); color:#000; border:none; padding:5px 10px; border-radius:5px; cursor:pointer;" onclick="abrirModalAbonoProv('${nombre}')">💸</button> 
                    <button style="background:var(--danger); color:white; border:none; padding:5px 10px; border-radius:5px; cursor:pointer;" onclick="abrirModalAuthProv('${nombre}')">🗑️</button>
                </td>
            </tr>`; 
        }
    }); 
    
    let tbody = document.getElementById('prov_lista');
    if (tbody) {
        tbody.innerHTML = count > 0 ? html : `<tr><td colspan="3" style="text-align:center; padding:15px; color:gray;">No hay proveedores registrados en esta sucursal</td></tr>`; 
    }
}
function abrirHistorialProv(nombre) {
    let p = proveedores[nombre]; if(!p) return;
    document.getElementById('hist_prov_nom').innerText = nombre; document.getElementById('hist_prov_saldo').innerText = (p.saldo || 0).toFixed(2);
    document.getElementById('hist_prov_status').innerHTML = p.saldo <= 0 ? '<span style="background:var(--s); color:white; padding:5px 15px; border-radius:20px; font-weight:bold;">✅ AL CORRIENTE</span>' : '<span style="background:var(--danger); color:white; padding:5px 15px; border-radius:20px; font-weight:bold;">⚠️ PENDIENTE</span>';
    document.getElementById('hist_prov_lista').innerHTML = (p.historial || []).map(h => `<tr><td>${h.fecha} ${h.hora}</td><td><b>${h.tipo}</b></td><td>${h.detalle}</td><td style="text-align:right; color:${h.tipo === 'Compra' ? 'var(--danger)' : 'var(--s)'};">...$${(h.monto||0).toFixed(2)}</td></tr>`).join('') || '<tr><td colspan="4">Vacio</td></tr>';
    document.getElementById('modalHistorialProv').style.display = 'block';
}
function abrirModalAbonoProv(nombre) { provAbonoActual = nombre; document.getElementById('abono_prov_nom').innerText = nombre; document.getElementById('abono_prov_deuda').innerText = (proveedores[nombre].saldo||0).toFixed(2); document.getElementById('abono_prov_monto').value = ''; document.getElementById('modalAbonoProv').style.display = 'block'; setTimeout(()=>document.getElementById('abono_prov_monto').focus(), 100); }
window.confirmarAbonoProv = async function() {
    let idProv = typeof provAbonoActual !== 'undefined' ? provAbonoActual : null;

    if (!idProv || !proveedores[idProv]) {
        let provHtml = document.getElementById('abono_prov_nom').innerText || "";
        let provBuscado = provHtml.trim().toLowerCase();
        
        idProv = Object.keys(proveedores).find(key => {
            let p = proveedores[key];
            let nombreP = p.nom || p.nombre || p.proveedor || "";
            return nombreP.trim().toLowerCase() === provBuscado;
        });
    }

    if (!idProv || !proveedores[idProv]) {
        return alert("❌ Proveedor no encontrado. Cierra la ventana e intenta de nuevo.");
    }

    let p = proveedores[idProv];
    let monto = parseFloat(document.getElementById('abono_prov_monto').value) || 0;
    let metodo = document.getElementById('abono_prov_metodo').value;

    if (monto <= 0) return alert("❌ Ingresa un monto válido mayor a 0.");

    let nombreReal = p.nom || p.nombre || p.proveedor || "Proveedor";
    let deudaAnterior = parseFloat(p.deuda !== undefined ? p.deuda : p.saldo) || 0;
    let nuevaDeuda = parseFloat(Math.max(0, deudaAnterior - monto).toFixed(2));
    
    if (p.deuda !== undefined) p.deuda = nuevaDeuda;
    else p.saldo = nuevaDeuda;

    let hoy = typeof getFechaLocal === 'function' ? getFechaLocal() : new Date().toISOString().split('T')[0];
    let hora = new Date().toLocaleTimeString();

    if (!p.historial) p.historial = [];
    p.historial.push({
        id_movimiento: Date.now(),
        fecha: hoy,
        hora: hora,
        tipo: 'Abono / Pago',
        monto: monto, 
        detalle: `Pago en ${metodo}`
    });

    proveedores[idProv] = p;
    try { localStorage.setItem("pos_proveedores_v1", JSON.stringify(proveedores)); } catch(e){}
    
    // ☁️ Actualizar proveedor en PocketBase
    if (typeof pb !== 'undefined') {
        (async () => {
            try {
                let provNube = await pb.collection('proveedores').getFirstListItem(`doc_id="${idProv}"`);
                if (provNube && provNube.id) {
                    await pb.collection('proveedores').update(provNube.id, { data: p });
                }
            } catch(e) {
                console.warn("Error actualizando proveedor en PB:", e);
            }
        })();
    } else if (typeof db !== 'undefined') {
        try { db.collection("proveedores").doc(String(idProv)).set(p); } catch(e) {}
    }

    // 🌟 REGISTRAR LA SALIDA DE DINERO EN CAJA (Si se pagó en Efectivo de caja)
    if (metodo && metodo.toLowerCase().includes("efectivo")) {
        let idMov = Date.now();
        let miNombre = typeof usuarioActual !== 'undefined' ? usuarioActual : 'Cajero';
        let idSesionTurno = (window.sesionCajaActual ? window.sesionCajaActual.id : null);
        let sucMov = String(typeof sucursalActual !== 'undefined' ? sucursalActual : 'Matriz').replace(/📍/g, '').trim();

        let nuevoMov = { 
            id: idMov, 
            id_sesion_caja: idSesionTurno, 
            fecha: hoy, 
            hora: hora, 
            cajero: miNombre, 
            sucursal: sucMov, 
            tipo: "Retiro",
            monto: monto, 
            motivo: `Pago a proveedor: ${nombreReal}` 
        };
        
        window.movimientos = window.movimientos || [];
        window.movimientos.push(nuevoMov); 
        try { localStorage.setItem("pos_movimientos_v1", JSON.stringify(window.movimientos)); } catch(e){}

        // 🚀 1. INYECCIÓN ACUMULADOR (Resta del cajón físico)
        if (typeof window.actualizarAcumuladorSesion === 'function') {
            window.actualizarAcumuladorSesion('retiro', monto);
        }

        // ☁️ 2. Subida del movimiento a PocketBase
        if (typeof pb !== 'undefined') {
            (async () => {
                try {
                    await pb.collection('movimientos').create({ doc_id: String(idMov), data: nuevoMov });
                } catch(e) { console.warn("Error guardando movimiento de pago prov en PB:", e); }
            })();
        } else if (typeof db !== 'undefined') {
            try { db.collection("movimientos").doc(String(idMov)).set(nuevoMov); } catch(e) {}
        }
    }

    let modal = document.getElementById('modalAbonoProv');
    if (modal) modal.style.display = 'none';
    
    if (typeof renderProveedores === 'function') renderProveedores();
    if (typeof renderCorte === 'function') renderCorte();
    
    alert(`✅ Pago de $${monto.toFixed(2)} aplicado correctamente.\nNueva deuda de ${nombreReal}: $${nuevaDeuda.toFixed(2)}`);
};
function abrirModalAuthProv(nombre) { window.provActualEliminar = nombre; document.getElementById('auth_prov_nom').innerText = nombre; document.getElementById('auth_admin_pin').value = ''; document.getElementById('modalAuthAdminProv').style.display = 'block'; setTimeout(() => document.getElementById('auth_admin_pin').focus(), 100); }
async function confirmarEliminacionProv() {
    let prov = window.provActualEliminar; 
    if (!prov || !proveedores[prov]) return;
    
    let pinInput = document.getElementById('auth_admin_pin');
    let pin = pinInput ? pinInput.value : '';
    
    if (usuariosData["Admin"] && usuariosData["Admin"].pin === pin) {
        try {
            // 1. Borramos de la memoria RAM y disco local
            delete proveedores[prov]; 
            try { localStorage.setItem("pos_proveedores_v1", JSON.stringify(proveedores)); } catch(e) {}
            if (window.dbLocal && dbLocal.proveedores) {
                await dbLocal.proveedores.delete(prov).catch(() => {});
            }

            // 2. Borramos en PocketBase de forma síncrona con comillas simples
            if (typeof pb !== 'undefined') {
                try {
                    let pvNube = await pb.collection("proveedores").getFirstListItem(`doc_id='${prov}'`, { requestKey: null });
                    if (pvNube && pvNube.id) {
                        await pb.collection("proveedores").delete(pvNube.id, { requestKey: null });
                    }
                } catch (ePB) {
                    // Si el doc_id era directamente el ID de 15 caracteres de PocketBase
                    try {
                        await pb.collection("proveedores").delete(prov, { requestKey: null });
                    } catch(eDirecto) {
                        console.warn("⚠️ No se encontró el proveedor en PocketBase para eliminar:", ePB);
                    }
                }
            }

            // 3. Borramos en PocketBase (sin provocar 404)
            if (typeof pb !== 'undefined' && navigator.onLine) {
                try {
                    let negId = (pb.authStore?.record?.negocio_id || pb.authStore?.model?.negocio_id)
                        || localStorage.getItem('pos_negocio_id_saas') || '';
                    let lista = await pb.collection("proveedores").getFullList({
                        filter: negId ? `negocio_id="${negId}"` : '',
                        requestKey: null
                    });
                    let encontrado = lista.find(r =>
                        r.id === prov ||
                        r.doc_id === prov ||
                        r.data?.doc_id === prov ||
                        r.data?.nom === prov ||
                        r.data?.nombre === prov
                    );
                    if (encontrado) {
                        await pb.collection("proveedores").delete(encontrado.id, { requestKey: null });
                        console.log(`✅ Proveedor "${prov}" eliminado de la nube.`);
                    }
                } catch (errPB) {
                    console.warn("⚠️ Error al borrar proveedor en PocketBase:", errPB);
                }
            }

            if (typeof cerrarModales === 'function') cerrarModales(); 
            if (typeof renderProveedores === 'function') renderProveedores(); 
            
            alert("✅ Proveedor y deuda eliminados permanentemente.");

        } catch (error) {
            console.error("Error al eliminar proveedor:", error);
            alert("❌ Ocurrió un error al intentar eliminar.");
        }
    } else {
        alert("❌ PIN Incorrecto.");
    }
}
// ====================================================================
// === DASHBOARD, CORTES Y GASTOS ===
// ====================================================================
function calcularEfectivoEnCaja() {
    let hoy = getFechaLocal(); let ef = 0;
    ventas.forEach(v => {
        if(!v.anulada && (v.fecha || hoy) === hoy && v.sucursal === sucursalActual) {
            let mStr = v.metodo || '';
            if(mStr.includes('Efectivo')) {
                if (v.pagos && Array.isArray(v.pagos) && v.pagos.length > 0) { v.pagos.forEach(p => { if (p.metodo === 'Efectivo') ef += parseFloat(p.montoAplicado) || 0; }); } 
                else ef += parseFloat(v.total) || 0;
            }
        }
    });
    movimientos.forEach(m => {
        if((m.fecha || hoy) === hoy && m.sucursal === sucursalActual) {
            if(m.tipo === 'Ingreso') ef += parseFloat(m.monto) || 0; else if(m.tipo === 'Retiro') ef -= parseFloat(m.monto) || 0;
        }
    });
    return ef;
}

// 🔄 1. DETECTOR VISUAL DE TRANSFERENCIA
function toggleDestinoTransferencia() {
    let tipo = document.getElementById('mov_tipo').value;
    let bloque = document.getElementById('bloque_destino_transferencia');
    let selectDestino = document.getElementById('mov_cajero_destino');
    
    if (tipo === 'Transferencia') {
        bloque.style.display = 'flex';
        if (selectDestino) {
            selectDestino.innerHTML = "";
            let miNombre = typeof usuarioActual !== 'undefined' ? usuarioActual : 'Admin';
            
            // Lista mágica de las cajas de tu negocio
            let cajerosActivos = new Set(["Admin", "Martin", "Erika", "Yaqui", "Are", "Rigel", "Heigts", "Alex"]);
            
            cajerosActivos.forEach(cajero => {
                // No te puedes transferir a ti mismo
                if (cajero.toLowerCase() !== miNombre.toLowerCase()) {
                    let saldoC = typeof calcularCajaFisicaReal === 'function' ? calcularCajaFisicaReal(cajero) : 0;
                    selectDestino.innerHTML += `<option value="${cajero}">${cajero} (Saldo: $${saldoC.toFixed(2)})</option>`;
                }
            });
        }
    } else {
        bloque.style.display = 'none';
    }
}

// 🚪 2. ABRIR EL MODAL LIMPITO (Fiel a tus enfoques de foco)
function abrirModalMovimiento() { 
    document.getElementById('mov_monto').value = ''; 
    document.getElementById('mov_motivo').value = ''; 
    document.getElementById('mov_tipo').value = 'Ingreso';
    document.getElementById('bloque_destino_transferencia').style.display = 'none'; // oculto por defecto
    document.getElementById('modalMovimiento').style.display = 'block'; 
    setTimeout(() => document.getElementById('mov_monto').focus(), 100); 
}

// 💾 3. GUARDADO CONTABLE DOBLE VÍA
// ==========================================
// MÓDULO DE TRANSFERENCIAS Y AVISOS
// ==========================================

window.mostrarAvisoRapido = function(mensaje) {
    let toast = document.createElement('div');
    toast.style.position = 'fixed';
    toast.style.bottom = '30px';
    toast.style.left = '50%';
    toast.style.transform = 'translateX(-50%)'; 
    toast.style.backgroundColor = '#28a745'; 
    toast.style.color = '#fff';
    toast.style.padding = '12px 24px';
    toast.style.borderRadius = '8px';
    toast.style.boxShadow = '0px 4px 12px rgba(0,0,0,0.3)';
    toast.style.zIndex = '999999';
    toast.style.fontFamily = 'Arial, sans-serif';
    toast.style.fontSize = '15px';
    toast.style.fontWeight = 'bold';
    toast.style.textAlign = 'center';
    
    toast.innerHTML = mensaje.replace(/\n/g, '<br>');
    document.body.appendChild(toast);

    setTimeout(() => {
        toast.style.opacity = '0';
        toast.style.transition = 'opacity 0.5s ease';
        setTimeout(() => toast.remove(), 500);
    }, 3500);
};

window.guardarMovimiento = async function() {
    let tipo = document.getElementById('mov_tipo').value; 
    let monto = parseFloat(document.getElementById('mov_monto').value) || 0; 
    let motivo = document.getElementById('mov_motivo').value.trim() || 'Manual';
    
    if(monto <= 0) {
        if(typeof mostrarAvisoRapido === 'function') mostrarAvisoRapido("❌ Monto inválido.");
        else alert("❌ Monto inválido.");
        return;
    }
    
    let miNombre = typeof usuarioActual !== 'undefined' ? usuarioActual : 'Admin';
    let hoy = typeof getFechaLocal === 'function' ? getFechaLocal() : new Date().toISOString().split('T')[0];
    let hora = new Date().toLocaleTimeString();
    let sucMov = typeof sucursalActual !== 'undefined' ? sucursalActual : 'Matriz';
    let idSesionTurno = (window.sesionCajaActual ? window.sesionCajaActual.id : null);

    // 🌟 REGRESAMOS A TU ID NUMÉRICO CLÁSICO
    let idMovimiento = Date.now() + Math.floor(Math.random() * 1000);

    if (tipo === 'Transferencia') {
        let cajeroDestino = document.getElementById('mov_cajero_destino').value;
        if (!cajeroDestino) {
            if(typeof mostrarAvisoRapido === 'function') mostrarAvisoRapido("❌ Selecciona quién recibirá el dinero.");
            else alert("❌ Selecciona quién recibirá el dinero.");
            return;
        }

        let descripcionUnica = `🔄 TRASPASO ENVIADO: a ${cajeroDestino} (${motivo.toUpperCase()})`;

        let mRetiro = { 
            id: idMovimiento, id_sesion_caja: idSesionTurno, fecha: hoy, hora: hora, 
            cajero: miNombre, sucursal: sucMov, tipo: 'Retiro', monto: monto, motivo: descripcionUnica 
        };
        
        window.movimientos = window.movimientos || [];
        window.movimientos.push(mRetiro);
        
        if (typeof window.actualizarAcumuladorSesion === 'function') {
            window.actualizarAcumuladorSesion('retiro', monto);
        }

        if (typeof pb !== 'undefined') {
            try {
                // Mandamos a PocketBase SIN forzar el "id" principal
                await pb.collection("movimientos").create({ 
                    doc_id: String(idMovimiento), 
                    data: mRetiro 
                }, { requestKey: null });

                let idTransfer = Date.now() + Math.floor(Math.random() * 1000);
                let datosTransferencia = {
                    doc_id: String(idTransfer), emisor: miNombre, receptor: cajeroDestino, monto: monto,
                    fecha: hoy, hora: hora, estado: "pendiente",
                    data: { id: idTransfer, emisor: miNombre, receptor: cajeroDestino, monto: monto, fecha: hoy, hora: hora, estado: "pendiente" }
                };
                await pb.collection("transferencias").create(datosTransferencia, { requestKey: null });

            } catch (e) {
                // 🔥 SI HAY ERROR, LO IMPRIME EXACTO PARA SABER QUÉ COLUMNA FALTA
                console.error("❌ ERROR EXACTO EN TRANSFERENCIA NUBE:", e.data ? JSON.stringify(e.data, null, 2) : e);
            }
        }

        cerrarModales(); 
        if(typeof mostrarAvisoRapido === 'function') mostrarAvisoRapido(`✅ Traspaso enviado.\nSe descontaron $${monto.toFixed(2)} de tu caja.`);
        else alert(`✅ Traspaso enviado.\nSe descontaron $${monto.toFixed(2)} de tu caja.`);
    
    } else {
        let nuevoMov = { 
            id: idMovimiento, id_sesion_caja: idSesionTurno, fecha: hoy, hora: hora, 
            cajero: miNombre, sucursal: sucMov, tipo: tipo, monto: monto, motivo: motivo 
        };

        window.movimientos = window.movimientos || [];
        window.movimientos.push(nuevoMov); 
        
        if (typeof window.actualizarAcumuladorSesion === 'function') {
            window.actualizarAcumuladorSesion(tipo, monto); 
        }

        if (typeof pb !== 'undefined') {
            try {
                await pb.collection("movimientos").create({ 
                    doc_id: String(idMovimiento), 
                    data: nuevoMov 
                }, { requestKey: null });
            } catch (e) {
                // 🔥 SI HAY ERROR, LO IMPRIME EXACTO
                console.error("❌ ERROR EXACTO EN MOVIMIENTO NUBE:", e.data ? JSON.stringify(e.data, null, 2) : e);
            }
        }

        cerrarModales(); 
        if(typeof mostrarAvisoRapido === 'function') mostrarAvisoRapido(`✅ ${tipo} registrado.`);
        else alert(`✅ ${tipo} registrado.`);
    }

    try { localStorage.setItem("pos_movimientos_v1", JSON.stringify(window.movimientos)); } catch (e) {}
    if (typeof renderCorte === 'function') renderCorte();
};

window.abrirModalDevolucion = async function(idRecord, datosModal) {
    let monto = parseFloat(datosModal.monto) || 0;
    let idSesionTurno = (window.sesionCajaActual ? window.sesionCajaActual.id : null);
    let hoy = typeof getFechaLocal === 'function' ? getFechaLocal() : new Date().toISOString().split('T')[0];
    let hora = new Date().toLocaleTimeString();
    let sucMov = typeof sucursalActual !== 'undefined' ? sucursalActual : 'Matriz';
    let miNombre = typeof usuarioActual !== 'undefined' ? usuarioActual : 'Admin';

    let nuevoMov = {
        id: Date.now(), 
        id_sesion_caja: idSesionTurno, 
        fecha: hoy, 
        hora: hora,
        cajero: miNombre, 
        sucursal: sucMov, 
        tipo: "Ingreso", 
        monto: monto,
        motivo: `↩️ REEMBOLSO: Traspaso rechazado`
    };

    // 🔥 CORRECCIÓN AQUÍ: Forzamos la creación del arreglo si no existe
    window.movimientos = window.movimientos || [];
    window.movimientos.push(nuevoMov);

    try {
        await fetch("https://onyx-badger.pikapod.net/api/collections/movimientos/records", {
            method: "POST", headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ doc_id: String(nuevoMov.id), data: nuevoMov })
        });

        await fetch(`https://onyx-badger.pikapod.net/api/collections/transferencias/records/${idRecord}`, {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ estado: "cancelada", "data.estado": "cancelada" })
        });
    } catch(e) {}

    try { localStorage.setItem("pos_movimientos_v1", JSON.stringify(window.movimientos)); } catch (e) {}
    if (typeof renderCorte === 'function') renderCorte();

    if (typeof mostrarAvisoRapido === 'function') mostrarAvisoRapido(`✅ Reembolso de $${monto.toFixed(2)} devuelto a tu caja.`);
};




window.registrarGasto = function() { 
    let monto = parseFloat(prompt("💸 ¿Cuánto vas a retirar de la caja?")); 
    if (isNaN(monto) || monto <= 0) return; 
    
    let motivo = prompt("¿Motivo del gasto?"); 
    if (!motivo) return; 
    
    // Función original que usabas
    if (typeof procesarRetiroCaja === 'function') {
        procesarRetiroCaja(monto, `GASTO: ${motivo.toUpperCase()}`); 
    }
    
    // 🌟 INYECCIÓN ACUMULADOR: Le avisamos a la nube que salió dinero
    if (typeof window.actualizarAcumuladorSesion === 'function') {
        window.actualizarAcumuladorSesion('retiro', monto);
    }
    
    if (typeof renderCorte === 'function') renderCorte();
};
window.registrarPrecorte = function() { 
    // 🌟 Leemos el esperado exacto desde nuestra sesión en vivo (Acumulador)
    let ef = 0;
    if (window.sesionCajaActual && window.sesionCajaActual.efectivo_esperado !== undefined) {
        ef = parseFloat(window.sesionCajaActual.efectivo_esperado) || 0;
    } else if (typeof calcularEfectivoEnCaja === 'function') {
        ef = calcularEfectivoEnCaja();
    } else {
        ef = (typeof currentCorteData !== 'undefined' && currentCorteData ? currentCorteData.esperado : 0);
    }

    let monto = parseFloat(prompt(`✂️ PRECORTE DE CAJA\nEfectivo Esperado: $${ef.toFixed(2)}\n¿Cuánto vas a retirar a bóveda/dueño?`)); 
    
    if (isNaN(monto) || monto <= 0) return; 
    monto = parseFloat(monto.toFixed(2));

    if (ef > 0 && monto > ef && !confirm(`⚠️ El monto a retirar ($${monto.toFixed(2)}) es mayor al efectivo calculado ($${ef.toFixed(2)}). ¿Deseas continuar?`)) return; 
    
    // 1. Procesa el retiro original
    if (typeof procesarRetiroCaja === 'function') {
        procesarRetiroCaja(monto, "PRECORTE"); 
    }
    
    // 🌟 2. INYECCIÓN ACUMULADOR: Le avisa a la nube para no causar faltantes
    if (typeof window.actualizarAcumuladorSesion === 'function') {
        window.actualizarAcumuladorSesion('retiro', monto);
    }
    
    // 3. Refresca la pantalla
    if (typeof renderCorte === 'function') renderCorte();
};

window.procesarRetiroCaja = function(monto, motivo) {
    let montoLimpio = parseFloat(parseFloat(monto).toFixed(2));
    if (isNaN(montoLimpio) || montoLimpio <= 0) return alert("❌ Monto inválido.");

    let idMov = Date.now(); 
    let nuevoMov = { 
        id: idMov, 
        id_sesion_caja: (window.sesionCajaActual ? window.sesionCajaActual.id : null), // 👈 VÍNCULO CON EL TURNO
        fecha: (typeof getFechaLocal === 'function' ? getFechaLocal() : new Date().toISOString().split('T')[0]), 
        hora: new Date().toLocaleTimeString(), 
        cajero: (typeof usuarioActual !== 'undefined' ? usuarioActual : "Admin"), 
        sucursal: (typeof sucursalActual !== 'undefined' ? sucursalActual : "Matriz"), 
        tipo: 'Retiro', 
        monto: montoLimpio, 
        motivo: motivo 
    };

    if (typeof movimientos !== 'undefined') {
        movimientos.push(nuevoMov); 
        // 🛡️ Paracaídas de memoria local
        try { localStorage.setItem("pos_movimientos_v1", JSON.stringify(movimientos)); } catch(e){}
    }

    if (typeof db !== 'undefined') {
        db.collection("movimientos").doc(String(idMov)).set(nuevoMov)
          .catch(e => console.error("Error guardando retiro en nube:", e));
    }

    alert(`✅ Registrado retiro por $${montoLimpio.toFixed(2)} (${motivo})`); 

    if (typeof tabActual !== 'undefined' && tabActual === 'r-tab' && typeof renderCorte === 'function') {
        renderCorte();
    }
};

let movimientoPendienteCancelar = null;

window.abrirCancelacionMovimientos = function() {
    let hoy = (typeof getFechaLocal === 'function' ? getFechaLocal() : new Date().toISOString().split('T')[0]); 
    let sucReal = String(sucursalActual || "").replace(/📍/g, '').trim();
    let sesionActiva = (typeof sesionCajaActual !== 'undefined' && sesionCajaActual && sesionCajaActual.estado === 'abierta') ? sesionCajaActual : null;

    // 🌟 FILTRADO INTELIGENTE: Si hay turno nocturno activo, busca los movimientos de ese turno; si no, busca por la fecha del calendario.
    let movsDelTurno = movimientos.filter(m => {
        let esMismaSucursal = (!m.sucursal || m.sucursal === sucReal || (sucReal === "Matriz" && !m.sucursal));
        if (!m || m.anulado) return false;

        if (sesionActiva) {
            return m.id_sesion_caja === sesionActiva.id && esMismaSucursal;
        }
        return m.fecha === hoy && esMismaSucursal;
    });

    if (movsDelTurno.length === 0) {
        return alert("⚠️ No hay movimientos o gastos registrados en el turno de hoy para cancelar.");
    }

    let opciones = "📋 CANCELACIÓN DE MOVIMIENTOS / GASTOS:\n\n" + 
        movsDelTurno.map((m, i) => `[ ${i + 1} ] 🕒 ${m.hora} - ${m.tipo.toUpperCase()}: $${parseFloat(m.monto).toFixed(2)} (${m.motivo})`).join('\n') + 
        "\n\n👉 Ingresa el NÚMERO del movimiento que deseas ANULAR:";

    let seleccion = prompt(opciones); 
    if (!seleccion) return;

    let idx = parseInt(seleccion) - 1; 
    if (isNaN(idx) || idx < 0 || idx >= movsDelTurno.length) {
        return alert("❌ Selección inválida.");
    }

    movimientoPendienteCancelar = movsDelTurno[idx];
    
    // Mostramos el modal de seguridad para solicitar el PIN de Administrador
    let inputPin = document.getElementById('input_pin_seguro');
    let modalPin = document.getElementById('modal_pin_seguro');
    
    if (inputPin && modalPin) {
        inputPin.value = ''; 
        modalPin.style.display = 'flex'; 
        setTimeout(() => inputPin.focus(), 100); 
    } else {
        // Si no existe modal, usamos un prompt directo de respaldo
        let pass = prompt("🔒 Ingrese PIN de Administrador para confirmar la anulación:");
        if (pass) ejecutarAnulacionMovimiento(pass);
    }
};

// 🌟 FUNCIÓN QUE REALIZA LA ANULACIÓN DEFINTIVA TRAS VALIDAR EL PIN
window.ejecutarAnulacionMovimiento = function(pinIngresado) {
    if (!movimientoPendienteCancelar) return;

    let pass = pinIngresado || (document.getElementById('input_pin_seguro') ? document.getElementById('input_pin_seguro').value : "");
    
    if (!usuariosData || !usuariosData["Admin"] || usuariosData["Admin"].pin !== pass) {
        return alert("❌ PIN de Administrador incorrecto. Operación cancelada.");
    }

    try {
        let mov = movimientoPendienteCancelar;
        let idMov = mov.id;

        // 1. Marcamos como anulado localmente
        let mIndex = movimientos.findIndex(m => m.id == idMov);
        if (mIndex !== -1) {
            movimientos[mIndex].anulado = true;
            movimientos[mIndex].motivo = `[ANULADO] ${movimientos[mIndex].motivo}`;
        }

        // 🛡️ Paracaídas de memoria local
        try { localStorage.setItem("pos_movimientos_v1", JSON.stringify(movimientos)); } catch(e){}

        // ☁️ 🚀 BLINDAJE FIREBASE: Solo actualizamos la bandera 'anulado'
        if (typeof db !== 'undefined') {
            db.collection("movimientos").doc(String(idMov)).set({
                anulado: true,
                motivo: `[ANULADO] ${mov.motivo}`
            }, { merge: true }).catch(e => console.error("Error al anular movimiento en la nube:", e));
        }

        let modalPin = document.getElementById('modal_pin_seguro');
        if (modalPin) modalPin.style.display = 'none';

        alert(`✅ Movimiento de $${parseFloat(mov.monto).toFixed(2)} (${mov.motivo}) cancelado correctamente.`);
        
        movimientoPendienteCancelar = null;

        // Refrescamos la pantalla de corte
        if (typeof renderCorte === 'function') renderCorte();

    } catch (error) {
        console.error("Error al cancelar movimiento:", error);
        alert("❌ Ocurrió un error al intentar cancelar el movimiento.");
    }
};
function cerrarModalPinSeguro() { document.getElementById('modal_pin_seguro').style.display = 'none'; }
window.verificarPinYCancelar = function() {
    let pass = document.getElementById('input_pin_seguro').value;
    if (usuariosData["Admin"] && pass === usuariosData["Admin"].pin) {
        document.getElementById('modal_pin_seguro').style.display = 'none';
        if(!confirm(`¿Borrar permanentemente este ${movimientoPendienteCancelar.tipo} por $${parseFloat(movimientoPendienteCancelar.monto).toFixed(2)}?`)) return;
        let indexGlobal = movimientos.findIndex(m => m.id === movimientoPendienteCancelar.id);
        if(indexGlobal !== -1) { movimientos.splice(indexGlobal, 1); localStorage.setItem("pos_movimientos_v1", JSON.stringify(movimientos)); }
        db.collection("movimientos").doc(String(movimientoPendienteCancelar.id)).delete();
        alert("✅ Eliminado."); if(tabActual==='r-tab') renderCorte(); 
    } else alert("❌ PIN");
};


window.renderCorte = async function() { 
    try {
        // 🔥 AUTO-REPARADOR DE MENÚS
        let elSucursal = document.getElementById('corte_sucursal');
        if (elSucursal && !elSucursal.dataset.vinculado) { elSucursal.addEventListener('change', window.renderCorte); elSucursal.dataset.vinculado = "true"; }
        
        let elCajero = document.getElementById('corte_cajero');
        if (elCajero && !elCajero.dataset.vinculado) { elCajero.addEventListener('change', window.renderCorte); elCajero.dataset.vinculado = "true"; }

        let elInicio = document.getElementById('corte_fecha_inicio');
        if (elInicio && !elInicio.dataset.vinculado) { elInicio.addEventListener('change', window.renderCorte); elInicio.dataset.vinculado = "true"; }

        let elFin = document.getElementById('corte_fecha_fin');
        if (elFin && !elFin.dataset.vinculado) { elFin.addEventListener('change', window.renderCorte); elFin.dataset.vinculado = "true"; }

        let fInicio = elInicio ? elInicio.value : ''; 
        let fFin = elFin ? elFin.value : ''; 
        let fCajero = elCajero ? elCajero.value.trim() : ''; 
        let fSuc = elSucursal ? String(elSucursal.value).replace(/📍/g, '').trim() : ''; 
        let hoy = (typeof getFechaLocal === 'function') ? getFechaLocal() : new Date().toISOString().split('T')[0];

        let sesionActiva = (typeof sesionCajaActual !== 'undefined' && sesionCajaActual && sesionCajaActual.estado === 'abierta') ? sesionCajaActual : null;
        let esFiltroHistorico = (fInicio && fInicio !== hoy) || (fFin && fFin !== hoy);

        let mapaVentas = {};
        (window.ventas || []).forEach(v => { if(v && v.id) mapaVentas[v.id] = v; });
        (window.ventasHistoricasTemporales || []).forEach(v => { if(v && v.id) mapaVentas[v.id] = v; });
        let todasLasVentas = Object.values(mapaVentas).sort((a,b) => a.id - b.id);

        let mapaMovs = {};
        (window.movimientos || []).forEach(m => { if(m && m.id) mapaMovs[m.id] = m; });
        (window.movsHistoricosTemporales || []).forEach(m => { if(m && m.id) mapaMovs[m.id] = m; });
        let todosLosMovs = Object.values(mapaMovs).sort((a,b) => a.id - b.id);

        let mapaCompras = {};
        (window.compras || []).forEach(c => { if(c && c.id) mapaCompras[c.id] = c; });
        let todasLasCompras = Object.values(mapaCompras).sort((a,b) => a.id - b.id);

        if(elCajero && elCajero.options.length <= 1 && todasLasVentas.length > 0) {
            let cajerosUnicos = [...new Set(todasLasVentas.map(v => v.cajero).filter(Boolean))];
            cajerosUnicos.forEach(c => elCajero.innerHTML += `<option value="${c}">${c}</option>`);
        }
        
        let ef=0, ta=0, trans=0, cr=0; let tVentas = 0, tUtilidad = 0, numVentas = 0;
        let ventasPorDia = {}, utilPorDia = {}, depsHash = {}, cajerosHash = {}, horasHash = {}, metricasCajero = {}, topProductosHash = {}; 
        let operacionesHTML = []; 
        let historialTicketsSumados = 0;
        let historialVentasSumadas = 0;

        let llavesConResumen = new Set(); // 🛡️ Registro de días que ya vienen resueltos de la nube

        // 🔍 Buscador inteligente del negocio_id (mismo que el consolidador)
        let negocio_id = (window.usuarioActual && window.usuarioActual.negocio_id) ||
                         (typeof pb !== 'undefined' && pb.authStore && pb.authStore.model && pb.authStore.model.negocio_id) ||
                         (typeof pb !== 'undefined' && pb.authStore && pb.authStore.record && pb.authStore.record.negocio_id) ||
                         window.negocio_id ||
                         window.negocioId ||
                         localStorage.getItem('negocio_id') ||
                         localStorage.getItem('pos_negocio_id');

        // ==========================================
        // 🚀 NUEVO MOTOR HÍBRIDO: LEER RESÚMENES PASADOS
        // ==========================================
        if (typeof pb !== 'undefined' && negocio_id && esFiltroHistorico) {
            try {
                let resumenes = await pb.collection('resumenes_diarios').getFullList({
                    filter: `negocio_id = '${negocio_id}'`,
                    requestKey: null
                });

                let coincidencias = 0;

                resumenes.forEach(r => {
                    let d = typeof r.data === 'string' ? JSON.parse(r.data) : r.data;
                    if (!d) return;

                    let rFecha = d.fecha || (r.doc_id ? r.doc_id.split('_')[0] : '');
                    let rSuc = String(d.sucursal || 'Matriz').replace(/📍/g, '').trim();
                    let rCaj = String(d.cajero || 'Admin').trim();

                    // Filtros de fecha, sucursal y cajero en memoria
                    if (fInicio && rFecha < fInicio) return;
                    if (fFin && rFecha > fFin) return;
                    if (fSuc && rSuc !== fSuc) return;
                    if (fCajero && rCaj !== fCajero) return;

                    coincidencias++;
                    llavesConResumen.add(`${rFecha}_${rSuc}_${rCaj}`);

                    let vDia = parseFloat(d.total_ventas) || 0;
                    let gDia = parseFloat(d.ganancia) || 0;
                    let tDia = parseInt(d.num_tickets) || 0;

                    tVentas += vDia;
                    tUtilidad += gDia;
                    numVentas += tDia;
                    ef += parseFloat(d.efectivo) || 0;
                    ta += parseFloat(d.tarjeta) || 0;
                    trans += parseFloat(d.transferencia) || 0;
                    cr += parseFloat(d.credito) || 0;

                    historialTicketsSumados += tDia;
                    historialVentasSumadas += vDia;
                    ventasPorDia[rFecha] = (ventasPorDia[rFecha] || 0) + vDia;
                    utilPorDia[rFecha] = (utilPorDia[rFecha] || 0) + gDia;

                    // Alimentar métricas y gráfica por cajero
                    cajerosHash[rCaj] = (cajerosHash[rCaj] || 0) + vDia;
                    if (!metricasCajero[rCaj]) metricasCajero[rCaj] = { total: 0, tickets: 0, horasUnicas: new Set() };
                    metricasCajero[rCaj].total += vDia;
                    metricasCajero[rCaj].tickets += tDia;
                    metricasCajero[rCaj].horasUnicas.add(rFecha);

                    // Fusionar Top Productos del pasado
                    if (d.top_productos) {
                        Object.keys(d.top_productos).forEach(cod => {
                            if (!topProductosHash[cod]) topProductosHash[cod] = { nombre: d.top_productos[cod].nombre, cantidad: 0, total: 0, ganancia: 0 };
                            topProductosHash[cod].cantidad += d.top_productos[cod].cantidad || 0;
                            topProductosHash[cod].total += d.top_productos[cod].total || 0;
                            topProductosHash[cod].ganancia += d.top_productos[cod].ganancia || 0;
                        });
                    }
                });

                console.log(`📊 Dashboard Híbrido: ${resumenes.length} resúmenes en nube | ${coincidencias} coinciden con [${fInicio} a ${fFin}]`);

                if (historialTicketsSumados > 0) {
                    operacionesHTML.push({
                        id: 0,
                        html: `<tr style="background:#e9ecef; font-weight:bold; color:#495057;"><td colspan="2">📅 Días Anteriores (Historial)</td><td>${fSuc || 'Todas'}</td><td style="color:var(--s);">+$${historialVentasSumadas.toFixed(2)}</td><td>Consolidado</td><td>Resumen en la nube de ${historialTicketsSumados} tickets pasados</td></tr>`
                    });
                }
            } catch (err) {
                console.warn("⚠️ Error leyendo resúmenes históricos de PocketBase:", err);
            }
        }

        if (todasLasVentas.length === 0 && todosLosMovs.length === 0 && todasLasCompras.length === 0 && historialTicketsSumados === 0) {
            if(document.getElementById('r_lista_ventas')) document.getElementById('r_lista_ventas').innerHTML = "<tr><td colspan='6' style='text-align:center'>Vacio</td></tr>";
            if (typeof dibujarTopProductos === 'function') window.dibujarTopProductos(topProductosHash);
            if (typeof actualizarGraficasBI === 'function') window.actualizarGraficasBI({}, {}, {}, {}, {});
            return;
        }

        // ==========================================
        // 🌟 1. FILTRO DE VENTAS (HOY + RESPALDO DE DÍAS SIN RESUMEN)
        // ==========================================
        let filteredVentas = todasLasVentas.filter(v => { 
            let vSuc = String(v.sucursal || "Matriz").replace(/📍/g, '').trim();
            let vCaj = String(v.cajero || "").trim();
            let vFecha = v.fecha || hoy; 

            // 🛑 REGLA HÍBRIDA INTELIGENTE: Si ese turno (Fecha + Sucursal + Cajero) YA vino de la nube, no se vuelve a sumar
            let vCajNorm = String(v.cajero || "Admin").trim();
            let llaveVenta = `${vFecha}_${vSuc}_${vCajNorm}`;
            if (vFecha !== hoy && llavesConResumen.has(llaveVenta)) return false;

            if (fInicio && vFecha < fInicio) return false;
            if (fFin && vFecha > fFin) return false;

            if (sesionActiva && !esFiltroHistorico) {
                return (v.id_sesion_caja === sesionActiva.id || vFecha === hoy) && 
                       (!fCajero || vCaj === fCajero) && 
                       (!fSuc || vSuc === fSuc);
            }
            
            return (!fCajero || vCaj === fCajero) && (!fSuc || vSuc === fSuc); 
        });
        
        filteredVentas.forEach(v => {
            if(!v.anulada) {
                let tVentaTicket = parseFloat(v.total) || 0; 
                if (Number.isNaN(tVentaTicket)) tVentaTicket = 0;

                let dStr = v.fecha || hoy; 
                let nomCajero = v.cajero || 'Desconocido';
                let esAbono = (v.metodo || '').toLowerCase().includes('abono');

                if (!esAbono) {
                    numVentas++; 
                    tVentas += tVentaTicket;
                    let fechaObj = new Date(v.id); let horaMilitar = fechaObj.getHours().toString().padStart(2, '0') + ":00"; 
                    horasHash[horaMilitar] = (horasHash[horaMilitar] || 0) + tVentaTicket;
                    
                    if (!metricasCajero[nomCajero]) metricasCajero[nomCajero] = { total: 0, tickets: 0, horasUnicas: new Set() };
                    metricasCajero[nomCajero].total += tVentaTicket; 
                    metricasCajero[nomCajero].tickets += 1; 
                    metricasCajero[nomCajero].horasUnicas.add(dStr + "-" + horaMilitar);
                    
                    ventasPorDia[dStr] = (ventasPorDia[dStr] || 0) + tVentaTicket; 
                    cajerosHash[nomCajero] = (cajerosHash[nomCajero] || 0) + tVentaTicket;
                }

                if (v.pagos && Array.isArray(v.pagos) && v.pagos.length > 0) { 
                    v.pagos.forEach(p => { 
                        let m = parseFloat(p.montoAplicado) || 0; 
                        if (Number.isNaN(m)) m = 0;
                        if(p.metodo === 'Efectivo') ef += m; else if(p.metodo === 'Tarjeta') ta += m; else if(p.metodo === 'Transferencia') trans += m; else if(p.metodo === 'Crédito') cr += m; 
                    }); 
                } else { 
                    let mStr = v.metodo || ''; 
                    if(mStr.includes('Efectivo')) ef += tVentaTicket; else if(mStr.includes('Tarjeta')) ta += tVentaTicket; else if(mStr.includes('Transferencia')) trans += tVentaTicket; else if(mStr.includes('Crédito')) cr += tVentaTicket; 
                }

                let utilTicket = 0; 
                let listaItemsTicket = v.detalles || (Array.isArray(v.items) ? v.items : []);

                if (listaItemsTicket.length > 0 && !esAbono) { 
                    listaItemsTicket.forEach(d => { 
                        if(d.can > 0) { 
                            let costoUnitario = parseFloat(d.costo) || parseFloat(d.cos) || 0;
                            if (Number.isNaN(costoUnitario)) costoUnitario = 0;

                            if (costoUnitario === 0 && typeof inv !== 'undefined' && inv[d.cod]) {
                                let pCat = inv[d.cod];
                                let costoBase = parseFloat(pCat.cos_promedio !== undefined ? pCat.cos_promedio : (pCat.cos || 0));
                                if (Number.isNaN(costoBase)) costoBase = 0;
                                let ivaProd = parseFloat(pCat.iva) || 0;
                                if (Number.isNaN(ivaProd)) ivaProd = 0;
                                costoUnitario = costoBase * (1 + (ivaProd / 100));
                            }
                            
                            let subtotalItem = parseFloat(d.subtotal) || 0;
                            if (Number.isNaN(subtotalItem)) subtotalItem = 0;

                            if (subtotalItem === 0) {
                                let precioVenta = parseFloat(d.pv) || 0;
                                if (Number.isNaN(precioVenta)) precioVenta = 0;

                                if (precioVenta === 0 && typeof inv !== 'undefined' && inv[d.cod]) {
                                    precioVenta = parseFloat(inv[d.cod].pv) || 0;
                                    if (Number.isNaN(precioVenta)) precioVenta = 0;
                                }
                                subtotalItem = parseFloat(d.can || 1) * precioVenta;
                            }
                            
                            let gananciaArticulo = subtotalItem - (costoUnitario * parseFloat(String(d.can) || 1));
                            if (Number.isNaN(gananciaArticulo)) gananciaArticulo = 0;

                            utilTicket += gananciaArticulo;
                            depsHash[d.dep || "General"] = (depsHash[d.dep || "General"] || 0) + subtotalItem; 
                            
                            if (!topProductosHash[d.cod]) {
                                topProductosHash[d.cod] = { nombre: d.nom || 'Producto Desconocido', cantidad: 0, total: 0, ganancia: 0 };
                            }
                            let cantItem = parseFloat(d.can) || 0;
                            if (Number.isNaN(cantItem)) cantItem = 0;

                            topProductosHash[d.cod].cantidad += cantItem; 
                            topProductosHash[d.cod].total += subtotalItem;
                            topProductosHash[d.cod].ganancia += gananciaArticulo;
                        }
                    }); 
                }
                
                if (Number.isNaN(utilTicket)) utilTicket = 0;
                tUtilidad += utilTicket; 
                utilPorDia[dStr] = (utilPorDia[dStr] || 0) + utilTicket;
            }
            
            let classes = v.anulada ? 'anulada-row' : ''; let tag = v.anulada ? '<span style="color:red; font-weight:bold;">[ANULADA]</span> ' : '';
            let detallePagoText = v.pagoCon !== undefined && v.pagoCon > 0 ? `<br><small style="color:#666; font-style:italic;">(Pagó: $${parseFloat(v.pagoCon).toFixed(2)} | Cambio: $${parseFloat(v.cambio).toFixed(2)})</small>` : '';
            let itemsTexto = Array.isArray(v.items) ? v.items.map(x=>x.nom).join(', ') : (v.items || '');

            operacionesHTML.push({
                id: v.id,
                html: `<tr class="${classes}"><td>${v.fecha} ${v.hora}</td><td>${v.cajero}</td><td>${v.sucursal || 'Matriz'}</td><td style="font-weight:bold; color:var(--s);">+$${(parseFloat(v.total)||0).toFixed(2)}</td><td>${v.metodo}</td><td>${tag}${itemsTexto.substring(0,40)}${detallePagoText}</td></tr>`
            });
        }); 

        let ing_efectivo = 0, ret_efectivo = 0, flujo_ing_otros = 0, flujo_out_compras = 0, flujo_out_otros = 0;
        let listaRetirosGastos = []; 
        let listaIngresosExtra = []; 

        // ==========================================
        // 🌟 2. FILTRO DE MOVIMIENTOS 
        // ==========================================
        todosLosMovs.forEach(m => {
            let mFecha = m.fecha || hoy; 
            let mSuc = String(m.sucursal || "Matriz").replace(/📍/g, '').trim();
            let mCaj = String(m.cajero || "").trim();

            if(mFecha >= fInicio && mFecha <= fFin && (!fCajero || mCaj === fCajero) && (!fSuc || mSuc === fSuc)) { 
                let montoM = parseFloat(m.monto) || 0; 
                if (Number.isNaN(montoM)) montoM = 0;
                let mMotivo = (m.motivo || '').toLowerCase();
                
                if(m.tipo === 'Ingreso') { 
                    if (mMotivo.includes('tarjeta')) ta += montoM; 
                    else if (mMotivo.includes('transferencia') || mMotivo.includes('transf')) trans += montoM; 
                    else ing_efectivo += montoM; 
                    
                    flujo_ing_otros += montoM; 
                    listaIngresosExtra.push(m);
                } else if(m.tipo === 'Retiro') { 
                    ret_efectivo += montoM; 
                    if (mMotivo.includes('compra') || mMotivo.includes('proveedor')) flujo_out_compras += montoM; else flujo_out_otros += montoM; 
                    listaRetirosGastos.push(m);
                }
                
                let isIngreso = m.tipo === 'Ingreso';
                operacionesHTML.push({
                    id: m.id,
                    html: `<tr style="background:#fcfcfc;"><td>${m.fecha} ${m.hora}</td><td>${m.cajero || 'Admin'}</td><td>${m.sucursal || 'Matriz'}</td><td style="font-weight:bold; color:${isIngreso?'var(--s)':'var(--danger)'};">${isIngreso?'+':'-'}$${montoM.toFixed(2)}</td><td><span class="badge-kit" style="background:${isIngreso?'var(--info)':'var(--danger)'}">${m.tipo.toUpperCase()}</span></td><td>${m.motivo}</td></tr>`
                });
            } 
        });

        // ==========================================
        // 🌟 3. FILTRO DE COMPRAS 
        // ==========================================
        let comprasEfectivoTotal = 0;
        let filteredCompras = todasLasCompras.filter(c => {
            if (c.anulada) return false;
            let cSuc = String(c.sucursal || "Matriz").replace(/📍/g, '').trim();
            let cCaj = String(c.cajero || "").trim();
            let cFecha = c.fecha || hoy;

            if (fInicio && cFecha < fInicio) return false;
            if (fFin && cFecha > fFin) return false;

            if (sesionActiva && !esFiltroHistorico) {
                return (c.id_sesion_caja === sesionActiva.id || cFecha === hoy) && (!fCajero || cCaj === fCajero) && (!fSuc || cSuc === fSuc);
            }
            return (!fCajero || cCaj === fCajero) && (!fSuc || cSuc === fSuc);
        });

        filteredCompras.forEach(c => {
            let mMetodo = String(c.metodo || '').toLowerCase();
            let totalC = parseFloat(c.total) || 0;
            if (Number.isNaN(totalC)) totalC = 0;
            if (mMetodo.includes('efectivo')) comprasEfectivoTotal += totalC;
        });

        let efectivoEnCaja = ef + ing_efectivo - ret_efectivo - comprasEfectivoTotal;
        if (Number.isNaN(efectivoEnCaja)) efectivoEnCaja = 0;
        
        currentCorteData = {
            fondoInicial: 0, ventasTotales: tVentas, gananciaNeta: tUtilidad, numVentas: numVentas,     
            efectivoVentas: ef, tarjeta: ta, transferencia: trans, credito: cr,
            ingresos: ing_efectivo, retiros: ret_efectivo, comprasEfectivo: comprasEfectivoTotal,
            esperado: efectivoEnCaja, cajeroCorte: fCajero || "Todos", fechaInicio: fInicio, fechaFin: fFin
        };

        if (Number.isNaN(tVentas)) tVentas = 0;
        if (Number.isNaN(tUtilidad)) tUtilidad = 0;
        
        // 📊 INYECCIÓN DE TOTALES
        if(document.getElementById('kpi_ventas')) document.getElementById('kpi_ventas').innerText = "\$" + tVentas.toLocaleString('es-MX', {minimumFractionDigits: 2, maximumFractionDigits: 2});
        if(document.getElementById('kpi_ganancia')) document.getElementById('kpi_ganancia').innerText = "\$" + tUtilidad.toLocaleString('es-MX', {minimumFractionDigits: 2, maximumFractionDigits: 2});
        if(document.getElementById('kpi_no_ventas')) document.getElementById('kpi_no_ventas').innerText = numVentas;
        if(document.getElementById('kpi_ticket_prom')) document.getElementById('kpi_ticket_prom').innerText = "\$" + (numVentas > 0 ? (tVentas / numVentas) : 0).toLocaleString('es-MX', {minimumFractionDigits: 2, maximumFractionDigits: 2});
        
        let margenUtilidad = (tVentas > 0) ? ((tUtilidad / tVentas) * 100) : 0;
        if (Number.isNaN(margenUtilidad)) margenUtilidad = 0;
        if(document.getElementById('kpi_margen')) document.getElementById('kpi_margen').innerText = margenUtilidad.toFixed(2) + "%";
        

        // ==========================================
        // 📊 PROMEDIO DIARIO DEL RANGO SELECCIONADO
        // ==========================================
        let diasRango = 1;
        if (fInicio && fFin) {
            let [y1, m1, d1] = fInicio.split('-').map(Number);
            let [y2, m2, d2] = fFin.split('-').map(Number);
            let dt1 = new Date(y1, m1 - 1, d1);
            let dt2 = new Date(y2, m2 - 1, d2);
            let diff = Math.round((dt2 - dt1) / (1000 * 60 * 60 * 24)) + 1;
            diasRango = diff > 0 ? diff : 1;
        } else {
            let diasActivos = Object.keys(ventasPorDia).length;
            diasRango = diasActivos > 0 ? diasActivos : 1;
        }

        let promVentaDiaria = tVentas / diasRango;
        let promGananciaDiaria = tUtilidad / diasRango;

        // Guardarlo también en currentCorteData por si lo ocupas en reportes/impresiones
        currentCorteData.diasRango = diasRango;
        currentCorteData.promVentaDiaria = promVentaDiaria;
        currentCorteData.promGananciaDiaria = promGananciaDiaria;

        // Inyectar sub-etiqueta en la tarjeta de Ventas Totales
        let elKpiVentas = document.getElementById('kpi_ventas');
        if (elKpiVentas && elKpiVentas.parentElement) {
            let subV = document.getElementById('kpi_prom_venta_dia');
            if (!subV) {
                subV = document.createElement('div');
                subV.id = 'kpi_prom_venta_dia';
                subV.style.cssText = 'font-size: 12px; color: #6c757d; margin-top: 6px; font-weight: 600;';
                elKpiVentas.parentElement.appendChild(subV);
            }
            subV.innerText = `Prom. diario (${diasRango} ${diasRango === 1 ? 'día' : 'días'}): $${promVentaDiaria.toLocaleString('es-MX', {minimumFractionDigits: 2, maximumFractionDigits: 2})}`;
        }

        // Inyectar sub-etiqueta en la tarjeta de Ganancia Neta
        let elKpiGanancia = document.getElementById('kpi_ganancia');
        if (elKpiGanancia && elKpiGanancia.parentElement) {
            let subG = document.getElementById('kpi_prom_ganancia_dia');
            if (!subG) {
                subG = document.createElement('div');
                subG.id = 'kpi_prom_ganancia_dia';
                subG.style.cssText = 'font-size: 12px; color: #6c757d; margin-top: 6px; font-weight: 600;';
                elKpiGanancia.parentElement.appendChild(subG);
            }
            subG.innerText = `Prom. diario (${diasRango} ${diasRango === 1 ? 'día' : 'días'}): $${promGananciaDiaria.toLocaleString('es-MX', {minimumFractionDigits: 2, maximumFractionDigits: 2})}`;
        }
        if(document.getElementById('r_efectivo')) document.getElementById('r_efectivo').innerText = "\$"+efectivoEnCaja.toFixed(2); 
        if(document.getElementById('r_tarjeta')) document.getElementById('r_tarjeta').innerText = "\$"+ta.toFixed(2); 
        if(document.getElementById('r_transferencia')) document.getElementById('r_transferencia').innerText = "\$"+trans.toFixed(2); 
        if(document.getElementById('r_credito')) document.getElementById('r_credito').innerText = "\$"+cr.toFixed(2); 
        if(document.getElementById('r_total')) document.getElementById('r_total').innerText = "\$"+(efectivoEnCaja + ta + trans).toFixed(2);

        let contVentas = document.getElementById('r_lista_ventas');
        if(contVentas) {
            let maxFilas = 250; 
            let htmlInyectar = operacionesHTML.slice(0, maxFilas).map(op => op.html).join('');
            if (operacionesHTML.length > maxFilas) htmlInyectar += `<tr><td colspan='6' style='text-align:center; background:#ffefc0; color:#856404; font-weight:bold; padding: 10px;'>⚠️ Se muestran ${maxFilas} operaciones visualmente para que tu PC no se trabe. Tus totales SÍ incluyen las ${operacionesHTML.length} operaciones calculadas.</td></tr>`;
            contVentas.innerHTML = htmlInyectar || "<tr><td colspan='6' style='text-align:center'>No hay operaciones en este rango</td></tr>";
        }

        let htmlGastos = listaRetirosGastos.map(g => `<tr><td>${g.hora || ''}</td><td>${g.motivo || 'Retiro'}</td><td style="text-align:right; color:red;">-$${parseFloat(g.monto).toFixed(2)}</td></tr>`).join('');
        let cg = document.getElementById('cc_lista_gastos'); if(cg) cg.innerHTML = htmlGastos || '<tr><td colspan="3" style="text-align:center; color:#888;">No hubo retiros</td></tr>';
        
        let htmlIngresos = listaIngresosExtra.map(g => `<tr><td>${g.hora || ''}</td><td>${g.motivo || 'Ingreso'}</td><td style="text-align:right; color:#28a745;">+$${parseFloat(g.monto).toFixed(2)}</td></tr>`).join('');
        let ci = document.getElementById('ci_lista_ingresos') || document.getElementById('cc_lista_ingresos'); if(ci) ci.innerHTML = htmlIngresos || '<tr><td colspan="3" style="text-align:center; color:#888;">No hubo ingresos extra</td></tr>';

        let elemDetalleTexto = document.getElementById('cierre_detalle_texto') || document.getElementById('cc_detalle_arqueo');
        if (elemDetalleTexto) {
            let txt = "";
            if (listaIngresosExtra.length > 0) {
                txt += "🟢 OTROS INGRESOS (Abonos, Entradas):\n";
                listaIngresosExtra.forEach(i => txt += ` + $${parseFloat(i.monto).toFixed(2)} | 📥 ${i.motivo} (${i.hora || ''})\n`);
                txt += "\n";
            }
            if (listaRetirosGastos.length > 0) {
                txt += "🔴 GASTOS Y RETIROS (Salidas, Traspasos):\n";
                listaRetirosGastos.forEach(r => txt += ` - $${parseFloat(r.monto).toFixed(2)} | 🔄 ${r.motivo} (${r.hora || ''})\n`);
            }
            if (!txt) txt = "(No hay ingresos ni gastos extra registrados en este turno)";
            elemDetalleTexto.innerText = txt;
        }

        let htmlCajerosKpi = Object.keys(metricasCajero).map(c => {
            let m = metricasCajero[c];
            let hrs = m.horasUnicas.size > 0 ? m.horasUnicas.size : 1;
            return `<tr><td><b>${c}</b></td><td>$${m.total.toFixed(2)}</td><td>$${(m.tickets>0?(m.total/m.tickets):0).toFixed(2)}</td><td style="color:var(--orange); font-weight:bold;">$${(m.total/hrs).toFixed(2)}</td></tr>`;
        }).join('');
        if(document.getElementById('kpi_tabla_cajeros')) document.getElementById('kpi_tabla_cajeros').innerHTML = htmlCajerosKpi || '<tr><td colspan="4" style="text-align:center;">Vacio</td></tr>';

        if(document.getElementById('flujo_in_efectivo')) {
            document.getElementById('flujo_in_efectivo').innerText = "\$" + ef.toFixed(2); 
            document.getElementById('flujo_in_digital').innerText = "\$" + (ta + trans).toFixed(2); 
            document.getElementById('flujo_in_otros').innerText = "\$" + flujo_ing_otros.toFixed(2); 
            document.getElementById('flujo_in_total').innerText = "\$" + (ef + ta + trans + flujo_ing_otros).toFixed(2);
            document.getElementById('flujo_out_compras').innerText = "\$" + (flujo_out_compras + comprasEfectivoTotal).toFixed(2); 
            document.getElementById('flujo_out_otros').innerText = "\$" + flujo_out_otros.toFixed(2); 
            document.getElementById('flujo_out_total').innerText = "\$" + (flujo_out_compras + comprasEfectivoTotal + flujo_out_otros).toFixed(2);
        }

        if (typeof dibujarTopProductos === 'function') window.dibujarTopProductos(topProductosHash);
        if (typeof actualizarGraficasBI === 'function') window.actualizarGraficasBI(ventasPorDia, utilPorDia, depsHash, cajerosHash, horasHash);
        
    } catch(err) { console.error("Error Dashboard:", err); }
};
// ====================================================================
// ☁️ DESCARGAR TICKETS DEL PASADO (BLINDADO CONTRA PÉRDIDA DE IDs)
// ====================================================================
window.descargarVentasNube = async function() {
    let fInicio = document.getElementById('corte_fecha_inicio').value; 
    let fFin = document.getElementById('corte_fecha_fin').value; 
    let btn = document.getElementById('btn_analizar_nube');
    
    if (!fInicio || !fFin) return alert("⚠️ Por favor, selecciona primero un rango de fechas.");
    
    btn.innerText = "⏳ DESCARGANDO TICKETS..."; 
    btn.disabled = true;

    try {
        // 1. Descarga controlada de VENTAS (Paginación suave sin asfixiar la RAM)
        let resV = [];
        let pagV = 1;
        let totV = 1;

        while (pagV <= totV) {
            let loteV = await pb.collection('ventas').getList(pagV, 100, {
                filter: `data.fecha >= "${fInicio}" && data.fecha <= "${fFin}"`,
                sort: '-created',
                requestKey: null
            });

            totV = loteV.totalPages;
            if (loteV.items && loteV.items.length > 0) {
                resV.push(...loteV.items);
            } else {
                break;
            }

            pagV++;
            if (pagV <= totV) await new Promise(resolve => setTimeout(resolve, 50));
        }
        
        let ventasNube = resV.map(r => {
            let d = (r.data && typeof r.data === 'object') ? r.data : r;
            d.id = r.doc_id || r.id || d.id;
            return d;
        });

        // 2. Descarga controlada de MOVIMIENTOS (Paginación suave de 100 en 100)
        let resM = [];
        let pagM = 1;
        let totM = 1;

        while (pagM <= totM) {
            let loteM = await pb.collection('movimientos').getList(pagM, 100, {
                filter: `data.fecha >= "${fInicio}" && data.fecha <= "${fFin}"`,
                sort: '-created',
                requestKey: null
            });

            totM = loteM.totalPages;
            if (loteM.items && loteM.items.length > 0) {
                resM.push(...loteM.items);
            } else {
                break;
            }

            pagM++;
            if (pagM <= totM) await new Promise(resolve => setTimeout(resolve, 50));
        }
        
        let movsNube = resM.map(r => {
            let d = (r.data && typeof r.data === 'object') ? r.data : r;
            d.id = r.doc_id || r.id || d.id;
            return d;
        });

        console.log(`✅ Dashboard: ${ventasNube.length} ventas y ${movsNube.length} movimientos procesados.`);

        window.ventasHistoricasTemporales = ventasNube;
        window.movsHistoricosTemporales = movsNube;
        
        // 🚀 1. Primero actualizamos los resúmenes en la nube y ESPERAMOS (await) a que termine
        if (typeof window.ejecutarConsolidadorFantasma === 'function') {
            btn.innerText = "⏳ CONSOLIDANDO RESÚMENES...";
            await window.ejecutarConsolidadorFantasma();
        }
        
        alert(`✅ Éxito: Se descargaron ${ventasNube.length} ventas y ${movsNube.length} movimientos.`); 
        
        // 🚀 2. Ahora sí dibujamos el Dashboard leyendo los resúmenes ya completos
        if (typeof renderCorte === 'function') await renderCorte();
        if (typeof calcularTotalesCorte === 'function') calcularTotalesCorte();
        
    } catch(err) { 
        console.error("⚠️ Error descargando Dashboard:", err);
        alert("❌ El servidor tardó en responder. Por favor intenta con un rango de fechas más corto (ej. 1 o 2 días)."); 
    } finally {
        btn.innerText = "☁️ DESCARGAR DE LA NUBE"; 
        btn.disabled = false;
    }
};
function actualizarGraficasBI(vDia, uDia, deps, cajs, horas) {
    if (chartBarInstance) chartBarInstance.destroy(); 
    if (chartDeptInstance) chartDeptInstance.destroy(); 
    if (chartCajeroInstance) chartCajeroInstance.destroy(); 
    if (chartHorasInstance) chartHorasInstance.destroy(); 

    let fc = Object.keys(vDia).sort();
    let promV = (typeof currentCorteData !== 'undefined' && currentCorteData.promVentaDiaria) ? currentCorteData.promVentaDiaria : 0;
    let promG = (typeof currentCorteData !== 'undefined' && currentCorteData.promGananciaDiaria) ? currentCorteData.promGananciaDiaria : 0;

    let ctx1 = document.getElementById('chartVentasDiarias'); 
    if (ctx1) {
        chartBarInstance = new Chart(ctx1.getContext('2d'), { 
            type: 'bar', 
            data: { 
                labels: fc, 
                datasets: [ 
                    { 
                        type: 'line',
                        label: 'Prom. Ventas', 
                        data: fc.map(() => promV), 
                        borderColor: '#ff9800', 
                        backgroundColor: 'rgba(255, 152, 0, 0.15)',
                        borderWidth: 2,
                        borderDash: [6, 6],
                        pointRadius: 0,
                        fill: false,
                        order: 0
                    },
                    { 
                        type: 'line',
                        label: 'Prom. Ganancia', 
                        data: fc.map(() => promG), 
                        borderColor: '#28a745', 
                        backgroundColor: 'rgba(40, 167, 69, 0.15)',
                        borderWidth: 2,
                        borderDash: [4, 4],
                        pointRadius: 0,
                        fill: false,
                        order: 0
                    },
                    { 
                        label: 'Ventas', 
                        data: fc.map(f => vDia[f]), 
                        backgroundColor: '#8ea1d8',
                        order: 1
                    }, 
                    { 
                        label: 'Ganancia', 
                        data: fc.map(f => uDia[f]), 
                        backgroundColor: '#475399',
                        order: 1
                    } 
                ] 
            }, 
            options: { responsive: true, maintainAspectRatio: false } 
        });
    }

    let ctx2 = document.getElementById('chartDept'); 
    if (ctx2) chartDeptInstance = new Chart(ctx2.getContext('2d'), { type: 'doughnut', data: { labels: Object.keys(deps), datasets: [{ data: Object.values(deps), backgroundColor: ['#64d0b2', '#007bff', '#28a745', '#17a2b8', '#ffc107', '#6f42c1', '#dc3545', '#fd7e14'] }] }, options: { responsive: true, maintainAspectRatio: false } });

    let ctx3 = document.getElementById('chartCajeros'); 
    if (ctx3) chartCajeroInstance = new Chart(ctx3.getContext('2d'), { type: 'doughnut', data: { labels: Object.keys(cajs), datasets: [{ data: Object.values(cajs), backgroundColor: ['#994769', '#343a40', '#6c757d', '#f8d7da', '#cce5ff', '#d4edda'] }] }, options: { responsive: true, maintainAspectRatio: false } });

    let hc = Object.keys(horas).sort();
    let ctx4 = document.getElementById('chartHoras'); 
    if (ctx4) chartHorasInstance = new Chart(ctx4.getContext('2d'), { type: 'bar', data: { labels: hc, datasets: [{ label: 'Ventas por Hora', data: hc.map(h => horas[h]), backgroundColor: '#fd7e14' }] }, options: { responsive: true, maintainAspectRatio: false } });
}
// ====================================================================
// ☁️ DESCARGAR ESTADÍSTICAS DEL PASADO DE FORMA INDEPENDIENTE
// ====================================================================

// ====================================================================
// === VISORES Y TICKETS (VENTAS Y COMPRAS) ===
// ====================================================================
// Extrae los datos actuales de #ticket_print_area para pasarlos a imprimirTicketSistema
function extraerDatosTicketDOM() {
    const getTxt = id => (document.getElementById(id)?.innerText || '').trim();
    const limpiarMonto = str => parseFloat(String(str || '0').replace(/[^0-9.-]/g, '')) || 0;

    // 1. Separar "18/12/2026, 16:34:15 - San Martin" si vienen juntos en #ticket_fecha
    let rawFecha = getTxt('ticket_fecha');
    let fecha = rawFecha;
    let sucursal = getTxt('ticket_print_nombre');

    if (rawFecha.includes(' - ')) {
        const partes = rawFecha.split(' - ');
        fecha = partes[0].trim();
        if (!sucursal) sucursal = partes.slice(1).join(' - ').trim();
    }

    // 2. Leer cliente si existe en pantalla (ej. "Cliente: Público General")
    let cliente = getTxt('ticket_cliente') || 'Publico General';
    if (!document.getElementById('ticket_cliente')) {
        const areaTexto = document.getElementById('ticket_print_area')?.innerText || '';
        const matchCli = areaTexto.match(/Cliente:\s*(.+)/i);
        if (matchCli) cliente = matchCli[1].trim();
    }
    cliente = cliente.replace(/^Cliente:\s*/i, '').trim();

    // 3. Leer filas de productos de #ticket_items
    const items = [];
    document.querySelectorAll('#ticket_items tr').forEach(tr => {
        const td = tr.querySelectorAll('td');
        if (td.length >= 3) {
            items.push({
                cant: td[0].innerText.trim(),
                nombre: td[1].innerText.trim(),
                importe: limpiarMonto(td[2].innerText)
            });
        }
    });

    return {
        sucursal: sucursal || (typeof sucursalActual !== 'undefined' ? sucursalActual : 'MI NEGOCIO'),
        detalles: getTxt('ticket_print_detalles'),
        fecha: fecha,
        cliente: cliente,
        items: items,
        total: limpiarMonto(getTxt('ticket_total')),
        metodo: getTxt('ticket_metodo').replace(/^M[eé]todo:\s*/i, '') || 'Efectivo',
        pagoCon: limpiarMonto(getTxt('ticket_pagado')),
        cambio: limpiarMonto(getTxt('ticket_cambio')),
        atendio: getTxt('ticket_cajero').replace(/^Atendi[oó]:\s*/i, ''),
        mensaje: getTxt('ticket_print_mensaje') || 'Gracias por su Preferencia\nNo fiscal'
    };
}
window.extraerDatosHistorialDOM = function() {
    const getTxt = id => (document.getElementById(id)?.innerText || '').trim();
    const limpiarMonto = str => parseFloat(String(str || '0').replace(/[^0-9.-]/g, '')) || 0;

    const area = document.getElementById('visor_print_area');
    const textoArea = area?.innerText || '';

    // 1. Fecha, folio y cliente desde #visor_fecha
    const rawFecha = getTxt('visor_fecha');
    const matchCli = textoArea.match(/Cliente:\s*(.+)/i);
    const cliente = matchCli ? matchCli[1].trim() : 'Publico General';

    // 2. Filas de #visor_items (CAN, DESC, IMP)
    const items = [];
    document.querySelectorAll('#visor_items tr').forEach(tr => {
        const td = tr.querySelectorAll('td');
        if (td.length >= 3) {
            items.push({
                cant: td[0].innerText.trim(),
                nombre: td[1].innerText.replace(/\s+/g, ' ').trim(),
                importe: limpiarMonto(td[2].innerText)
            });
        }
    });

    // 3. Sello de venta anulada si está visible
    const selloAnulado = document.getElementById('visor_sello_anulado');
    const anulada = selloAnulado ? getComputedStyle(selloAnulado).display !== 'none' : false;

    const detallesBase = 'COPIA DE TICKET';
    const detalles = anulada ? `${detallesBase} - ANULADA` : detallesBase;

    return {
        sucursal: getTxt('visor_print_nombre') || (typeof sucursalActual !== 'undefined' ? sucursalActual : 'MI NEGOCIO'),
        detalles,
        fecha: rawFecha.replace(/\n+/g, ' | '),
        cliente,
        items,
        total: limpiarMonto(getTxt('visor_total')),
        metodo: getTxt('visor_metodo') || 'Efectivo',
        pagoCon: limpiarMonto(getTxt('visor_pagado')),
        cambio: limpiarMonto(getTxt('visor_cambio')),
        atendio: getTxt('visor_cajero'),
        mensaje: anulada ? 'COMPROBANTE ANULADO' : 'Copia de ticket\nNo fiscal'
    };
};

// Reemplazo directo de tu imprimirTicket original
window.imprimirTicket = async function(divId) {
    // Tu lógica original queda intacta como función de respaldo (y para otros reportes/cortes)
    const imprimirPorNavegador = () => {
        document.querySelectorAll('.print-active').forEach(e => e.classList.remove('print-active'));
        const target = document.getElementById(divId);
        if (target) target.classList.add('print-active');
        window.print();
    };

    const cerrarModalAlTerminar = () => {
        const modal = document.getElementById('modalTicket');
        if (!modal || getComputedStyle(modal).display === 'none') return;

        // Dispara el botón CERRAR real para que tu POS limpie estados y devuelva el foco al buscador
        const btnCerrar = Array.from(modal.querySelectorAll('button'))
            .find(b => /cerrar/i.test(b.innerText));

        if (btnCerrar) {
            btnCerrar.click();
        } else {
            modal.style.display = 'none';
        }
    };

    // Si es el ticket de venta, pasa por el motor unificado (WebUSB / Serial / Navegador)
    if (divId === 'ticket_print_area' && typeof window.imprimirTicketSistema === 'function') {
        const datos = extraerDatosTicketDOM();
        await window.imprimirTicketSistema(datos, imprimirPorNavegador);
        cerrarModalAlTerminar();
        return;
    }

    // Copia de ticket desde Historial (NO cierra #modalVisor)
    if (divId === 'visor_print_area' && typeof window.imprimirTicketSistema === 'function') {
        const datos = window.extraerDatosHistorialDOM();
        await window.imprimirTicketSistema(datos, imprimirPorNavegador);
        return;
    }

    // Si llamas imprimirTicket('otro_div_de_corte_o_reporte'), usa window.print() normal
    imprimirPorNavegador();
};


// ====================================================================
// 🎟️ VISOR DE TICKETS ULTRA-RÁPIDO (CON MEMORIA DE NAVEGACIÓN Y CERO REINICIOS)
// ====================================================================

let ultimaFechaMesDescargada = "";
let ultimaFechaVisor = "";
currentVisorPos = -1;

async function abrirVisorTickets() { 
    let searchInput = document.getElementById('visor_search'); 
    let dateInput = document.getElementById('visor_date');
    let modal = document.getElementById('modalVisor');
    
    if (searchInput) searchInput.value = ''; 
    
    if (dateInput) {
        let hoy = new Date();
        let m = (hoy.getMonth() + 1).toString().padStart(2, '0');
        let d = hoy.getDate().toString().padStart(2, '0');
        dateInput.value = `${hoy.getFullYear()}-${m}-${d}`;
    }
    
    if (modal) modal.style.display = 'block';
    
    // Forzamos que al abrir desde cero vaya al último ticket
    await filtrarVisorTickets(true); 
    if (searchInput) setTimeout(() => searchInput.focus(), 100);
}

async function filtrarVisorTickets(forzarUltimoTicket = false) {
    let modal = document.getElementById('modalVisor');
    if (modal && modal.style.display !== 'block') return;

    let searchInput = document.getElementById('visor_search');
    let dateInput = document.getElementById('visor_date');

    let txt = searchInput ? searchInput.value.toLowerCase().trim() : '';
    let selectedDate = dateInput ? dateInput.value : '';
    let terms = txt ? txt.split(/\s+/) : [];

    let altDate = selectedDate;
    if (selectedDate.includes('-')) {
        let partes = selectedDate.split('-');
        altDate = `${partes[2]}/${partes[1]}/${partes[0]}`;
    }

    // 1. Descarga del día en PocketBase protegiendo devoluciones locales pendientes o más recientes
    if (selectedDate !== '' && typeof pb !== 'undefined' && navigator.onLine) {
        if (selectedDate !== ultimaFechaVisor) {
            ultimaFechaVisor = selectedDate;
            let counterEl = document.getElementById('visor_counter');
            if (counterEl) counterEl.innerText = "⚡...";

            try {
                let inicioDia = `${selectedDate} 00:00:00.000Z`;
                let finDia = `${selectedDate} 23:59:59.999Z`;

                let records = await pb.collection('ventas').getFullList({
                    filter: `created >= '${inicioDia}' && created <= '${finDia}'`,
                    sort: '-created',
                    requestKey: null
                });

                // Leer copias locales para no pisar cambios offline ni versiones más nuevas
                const mapaLocal = new Map();
                if (window.dbLocal && dbLocal.ventas) {
                    const locales = await dbLocal.ventas.toArray().catch(() => []);
                    locales.forEach(loc => {
                        const k = String(loc.folio || loc.doc_id || loc.id || '').trim();
                        if (k) mapaLocal.set(k, loc);
                    });
                }

                let nuevosParaDisco = [];
                records.forEach(r => {
                    let rawData = r.data || r;
                    if (typeof rawData === 'string') {
                        try { rawData = JSON.parse(rawData); } catch (e) {}
                    }

                    let folioReal = String(rawData.folio || rawData.doc_id || rawData.id_venta || r.doc_id || rawData.id || r.id).trim();
                    if (!folioReal) return;

                    const existenteLocal = mapaLocal.get(folioReal);
                    if (existenteLocal) {
                        if (existenteLocal.sync_pendiente === true) return;
                        const tsLocal = Number(existenteLocal.updatedAt) || 0;
                        const tsNube = Number(rawData.updatedAt) || 0;
                        if (tsLocal > tsNube) return;
                    }

                    nuevosParaDisco.push({
                        ...rawData,
                        id: folioReal,
                        doc_id: folioReal,
                        folio: folioReal,
                        pb_record_id: r.id,
                        created: r.created,
                        sync_pendiente: false
                    });
                });

                if (window.dbLocal && dbLocal.ventas && nuevosParaDisco.length > 0) {
                    await dbLocal.ventas.bulkPut(nuevosParaDisco).catch(() => {});
                }
            } catch (e) {
                console.warn("⚠️ No se pudo descargar el día en la nube:", e);
            }
        }
    }

    // 2. Extraer y deduplicar ventas dando prioridad a sync_pendiente y mayor updatedAt
    let todasLasVentasBrutas = [];
    if (window.dbLocal && dbLocal.ventas) {
        try { todasLasVentasBrutas = await dbLocal.ventas.toArray(); } catch (e) {}
    }
    if (typeof ventas !== 'undefined' && Array.isArray(ventas)) {
        todasLasVentasBrutas.push(...ventas);
    }
    if (Array.isArray(window.ventas) && window.ventas !== (typeof ventas !== 'undefined' ? ventas : null)) {
        todasLasVentasBrutas.push(...window.ventas);
    }

    const extraerFolioClave = (v) => {
        if (!v) return null;
        let d = v.data || {};
        let clave = v.folio || v.doc_id || v.id_venta || d.folio || d.doc_id || d.id_venta || v.id || d.id;
        return clave ? String(clave).trim() : null;
    };

    let mapaVentasUnicas = new Map();
    for (let i = 0; i < todasLasVentasBrutas.length; i++) {
        let v = todasLasVentasBrutas[i];
        let clave = extraerFolioClave(v);
        if (!clave) continue;

        if (!mapaVentasUnicas.has(clave)) {
            mapaVentasUnicas.set(clave, {
                ...v,
                id: clave,
                doc_id: clave,
                folio: clave
            });
        } else {
            let anterior = mapaVentasUnicas.get(clave);
            const pendAnt = anterior.sync_pendiente === true;
            const pendNuevo = v.sync_pendiente === true;
            const tsAnt = Number(anterior.updatedAt) || 0;
            const tsNuevo = Number(v.updatedAt) || 0;

            // Determinar cuál copia es la más reciente o tiene cambios sin subir
            const ganarNuevo = (pendNuevo && !pendAnt) || (!(pendAnt && !pendNuevo) && tsNuevo >= tsAnt);
            const base = ganarNuevo ? anterior : v;
            const ganador = ganarNuevo ? v : anterior;

            mapaVentasUnicas.set(clave, {
                ...base,
                ...ganador,
                id: clave,
                doc_id: clave,
                folio: clave,
                detalles: ganador.detalles || base.detalles || ganador.items || base.items,
                created: ganador.created || base.created
            });
        }
    }

    let todasLasVentas = Array.from(mapaVentasUnicas.values());

    // 3. Filtro de sucursal y fecha
    const limpiarSucursal = valor => String(valor || "").replace(/📍/g, "").trim().toLowerCase();
    const sucursalFiltro = limpiarSucursal(typeof sucursalActual !== "undefined" ? sucursalActual : "");

    let resultado = todasLasVentas.filter(v => {
        let sucVenta = limpiarSucursal(v.sucursal);
        return (!sucVenta || sucursalFiltro === "todas" || sucVenta === sucursalFiltro);
    });

    if (selectedDate !== '') {
        resultado = resultado.filter(v => {
            if (!v.fecha) return false;
            let f = String(v.fecha).trim();
            return (f === selectedDate || f === altDate);
        });
    }

    // 4. Filtro de búsqueda
    if (terms.length > 0) {
        resultado = resultado.filter(v => {
            let clientStr = v.cliente || v.nom || 'Público';
            if (clientStr === 'Público' || clientStr === 'Público General') {
                if (v.cliente_tel && typeof clientes !== 'undefined' && clientes[v.cliente_tel]) {
                    clientStr = clientes[v.cliente_tel].nom;
                }
            }
            let productosStr = "";
            if (v.detalles && Array.isArray(v.detalles)) {
                productosStr = v.detalles.map(d => `${d.cod || ''} ${d.nom || ''}`).join(" ");
            } else if (v.items) {
                productosStr = typeof v.items === 'string' ? v.items : JSON.stringify(v.items);
            }

            let idLimpio = String(v.doc_id || v.id || '');
            let textoBuscable = `${idLimpio} ${v.fecha || ''} ${clientStr} ${v.metodo || ''} ${productosStr}`.toLowerCase();
            return terms.every(t => textoBuscable.includes(t));
        });
    }

    // 5. Ordenamiento cronológico
    resultado.sort((a, b) => {
        const obtenerTiempo = (ticket) => {
            if (ticket.created) return new Date(ticket.created).getTime();
            let idLimpio = String(ticket.doc_id || ticket.id || '');
            if (/^\d{13,}/.test(idLimpio)) return parseInt(idLimpio.substring(0, 13), 10);
            let tiempoEscrito = new Date(`${ticket.fecha} ${ticket.hora}`).getTime();
            return isNaN(tiempoEscrito) ? 0 : tiempoEscrito;
        };
        return obtenerTiempo(a) - obtenerTiempo(b);
    });

    let ticketIdActual = (typeof currentVisorPos !== 'undefined' && currentVisorPos >= 0 && visorIndices && visorIndices[currentVisorPos])
        ? String(visorIndices[currentVisorPos].id || visorIndices[currentVisorPos].doc_id)
        : null;

    visorIndices = resultado.map((v, idx) => {
        let nombreRecuperado = v.cliente || v.nom || "Público General";
        let folioFinal = String(v.doc_id || v.id);
        return { ...v, cliente: nombreRecuperado, nom: nombreRecuperado, id: folioFinal, indexGlobal: idx };
    });

    if (visorIndices.length === 0) {
        let counter = document.getElementById('visor_counter'); if (counter) counter.innerText = "0 / 0";
        let vFecha = document.getElementById('visor_fecha'); if (vFecha) vFecha.innerText = "Vacío";
        let vItems = document.getElementById('visor_items'); if (vItems) vItems.innerHTML = `<tr><td colspan="3">N/A</td></tr>`;
        let vTotal = document.getElementById('visor_total'); if (vTotal) vTotal.innerText = "0.00";
        let btnAnular = document.getElementById('btn_anular_visor'); if (btnAnular) btnAnular.disabled = true;
    } else {
        if (!forzarUltimoTicket && ticketIdActual) {
            let posEncontrada = visorIndices.findIndex(x => String(x.id || x.doc_id) === ticketIdActual);
            currentVisorPos = (posEncontrada !== -1) ? posEncontrada : (visorIndices.length - 1);
        } else {
            currentVisorPos = visorIndices.length - 1;
        }
        if (typeof renderVisorActivo === 'function') renderVisorActivo();
    }
}
function navVisor(dir) { 
    let n = currentVisorPos + dir; 
    if(n >= 0 && n < visorIndices.length) { 
        currentVisorPos = n; 
        renderVisorActivo(); 
    } 
}

function renderVisorActivo() {
    if (!visorIndices || visorIndices.length === 0 || currentVisorPos < 0) return; 
    
    let vEstatica = visorIndices[currentVisorPos]; 
    if (!vEstatica) return;
    let v = vEstatica;
    
    if (typeof ventas !== 'undefined' && Array.isArray(ventas)) {
        let idBuscado = String(vEstatica.folio || vEstatica.doc_id || vEstatica.id);
        let versionViva = ventas.find(x => {
            if (!x) return false;
            let dSub = x.data || {};
            return String(x.id) === idBuscado || String(x.doc_id) === idBuscado || String(x.folio) === idBuscado ||
                   String(dSub.id) === idBuscado || String(dSub.doc_id) === idBuscado || String(dSub.folio) === idBuscado;
        });
        
        if (versionViva) {
            v = { ...vEstatica, ...versionViva };
            visorIndices[currentVisorPos] = v;
        }
    }

    let counterEl = document.getElementById('visor_counter');
    if (counterEl) counterEl.innerText = (currentVisorPos + 1) + " / " + visorIndices.length;
    
    let clientStr = v.cliente || v.nom || 'Público General';
    let fechaEl = document.getElementById('visor_fecha');
    if (fechaEl) {
        // Extraemos solo el número final aleatorio del ID
        let folioCorto = String(v.id).includes('_') ? String(v.id).split('_')[2] : v.id;
        
        // Versión limpia: sin mostrar la sucursal debajo de la hora
        fechaEl.innerText = `${v.fecha||''} ${v.hora||''}\nTicket ID: ${folioCorto}\nCliente: ${clientStr}`;
    }

    let html = '';
    let sumaTotalCobrada = 0;

    if (v.detalles && Array.isArray(v.detalles) && v.detalles.length > 0) { 
        html = v.detalles.map((d, i) => {
            let qty = parseFloat(d.can);
            let ex = !v.anulada ? (qty > 0 ? `<div class="no-print"><button style="background:var(--warning); color:#000; font-size:9px;" onclick="devolverArticuloVisor(${i})">↩️</button></div>` : `<div style="color:var(--danger); font-size:10px;">(Devuelto)</div>`) : '';
            
            let importeCobrado = parseFloat(d.subtotal) || parseFloat(d.importe) || 0;
            let cantidad = qty || (qty === 0 ? 0 : 1);
            let precioNormal = parseFloat(d.pv) || 0;
            if (precioNormal === 0 && typeof inv !== 'undefined' && inv[d.cod]) {
                precioNormal = parseFloat(inv[d.cod].pv) || 0;
            }
            let subtotalNormal = cantidad * precioNormal;
            if (subtotalNormal < importeCobrado || precioNormal === 0) {
                subtotalNormal = importeCobrado;
            }
            
            sumaTotalCobrada += importeCobrado;
            let rowHtml = `<tr><td style="vertical-align:top;">${cantidad}</td><td>${(d.nom||'').substring(0,15)} ${ex}</td><td style="text-align:right;">$${subtotalNormal.toFixed(2)}</td></tr>`;
            
            if (subtotalNormal > importeCobrado + 0.01) {
                let ahorroItem = subtotalNormal - importeCobrado;
                let porcentaje = Math.round((ahorroItem / subtotalNormal) * 100);
                rowHtml += `<tr><td colspan="2" style="text-align:right; font-size:11px;">↳ Desc (${porcentaje}%):</td><td style="text-align:right; font-size:11px;">-$${ahorroItem.toFixed(2)}</td></tr>`;
            }

            return rowHtml;
        }).join(''); 
    } else {
        html = `<tr><td colspan="3">${v.items || ''}</td></tr>`; 
    }
    
    let totVenta = parseFloat(v.total) || 0;
    if (sumaTotalCobrada > (totVenta + 0.01)) {
        let ahorroGlobal = sumaTotalCobrada - totVenta;
        html += `<tr><td colspan="2" style="text-align:right;"><b>DESC. EXTRA:</b></td><td style="text-align:right;">-$${ahorroGlobal.toFixed(2)}</td></tr>`;
    }

    let itemsEl = document.getElementById('visor_items');
    if (itemsEl) itemsEl.innerHTML = html;

    let totalEl = document.getElementById('visor_total');
    if (totalEl) totalEl.innerText = totVenta.toFixed(2); 

    let metodoEl = document.getElementById('visor_metodo');
    if (metodoEl) metodoEl.innerText = v.metodo || 'N/A'; 

    let pagoConVisor = v.recibido !== undefined ? parseFloat(v.recibido) : (v.pagoCon !== undefined ? parseFloat(v.pagoCon) : parseFloat(v.total || 0));
    let cambioVisor = v.cambio !== undefined ? parseFloat(v.cambio) : 0;
    
    let elPagado = document.getElementById('visor_pagado');
    if (elPagado) elPagado.innerText = pagoConVisor.toFixed(2);
    
    let elCambio = document.getElementById('visor_cambio');
    if (elCambio) elCambio.innerText = cambioVisor.toFixed(2);

    let cajeroEl = document.getElementById('visor_cajero');
    if (cajeroEl) cajeroEl.innerText = v.cajero || 'Admin';
    
    let btn = document.getElementById('btn_anular_visor'); 
    let sello = document.getElementById('visor_sello_anulado');
    if (btn) {
        if (v.anulada) { 
            if (sello) sello.style.display = 'block'; 
            btn.disabled = true; 
            btn.innerText = "❌ ANULADA"; 
        } else { 
            if (sello) sello.style.display = 'none'; 
            btn.disabled = false; 
            btn.innerText = "🔴 ANULAR"; 
        }
    }
}




// Visor Compras
let visorComprasIndices = []; let currentVisorCompraPos = 0;
async function abrirVisorCompras() { 
    if (typeof compras !== 'undefined' && compras.length === 0) { if (typeof db_compras !== 'undefined') compras = db_compras; else if (window.comprasGlobal) compras = window.comprasGlobal; }
    if (document.getElementById('visor_compras_date')) document.getElementById('visor_compras_date').value = getFechaLocal();
    filtrarVisorCompras(); document.getElementById('modalVisorCompras').style.display = 'block'; 
}



function filtrarVisorCompras() {
    let t = document.getElementById('visor_compras_search') ? document.getElementById('visor_compras_search').value.toLowerCase().trim() : ''; 
    let d = document.getElementById('visor_compras_date') ? document.getElementById('visor_compras_date').value : '';
    
    visorComprasIndices = compras.filter(c => c.sucursal === sucursalActual && (d === '' || c.fecha === d) && (t === '' || `${c.id} ${c.proveedor}`.toLowerCase().includes(t)));
    
    if (visorComprasIndices.length === 0) { 
        document.getElementById('visor_compras_counter').innerText = "0 / 0"; 
        document.getElementById('visor_compras_items').innerHTML = `<tr><td colspan="3">Vacio</td></tr>`; 
        document.getElementById('visor_compras_total').innerText = "0.00"; 
        
        // 🔴 Si no hay resultados en la búsqueda, escondemos el botón rojo para evitar errores
        let btnAnular = document.getElementById("btn_anular_compra_visor");
        if (btnAnular) btnAnular.style.display = "none";
        
    } else { 
        currentVisorCompraPos = visorComprasIndices.length - 1; 
        renderVisorCompraActiva(); 
    }
}

function renderVisorCompraActiva() {
    if (visorComprasIndices.length === 0) return; 
    let c = visorComprasIndices[currentVisorCompraPos]; 
    
    document.getElementById('visor_compras_counter').innerText = `${currentVisorCompraPos + 1} / ${visorComprasIndices.length}`;
    document.getElementById('visor_compras_fecha').innerText = `${c.fecha || ''} ${c.hora || ''}`; 
    document.getElementById('visor_compras_prov').innerText = c.proveedor || 'General'; 
    document.getElementById('visor_compras_folio').innerText = c.id || '-';
    
    let html = ''; let tot = 0;
    (c.items || []).forEach(x => { 
        let sub = (x.can * (parseFloat(x.cos)||0)) * (1 - (parseFloat(x.desc)||0)/100); 
        tot+=sub; 
        html+=`<tr><td>${x.can}</td><td>${x.nom}</td><td style="text-align:right;">$${sub.toFixed(2)}</td></tr>`; 
    });
    
    document.getElementById('visor_compras_items').innerHTML = html; 
    document.getElementById('visor_compras_total').innerText = (c.total !== undefined ? parseFloat(c.total) : tot).toFixed(2);

    // --- ✨ NUEVA LÓGICA COPIADA DE VENTAS PARA EL SELLO ANULADA ---
    let btnAnular = document.getElementById("btn_anular_compra_visor");
    
    // Eliminamos cualquier contenedor de marca previo para que no se dupliquen al avanzar tickets
    let marcaPrevia = document.getElementById("marca_anulada_compras");
    if (marcaPrevia) marcaPrevia.remove();

    if (c.anulada === true) {
        // 1. Creamos el hermoso letrero inclinado encima del ticket
        let contenedorPrint = document.getElementById("visor_compras_print_area");
        let selloHTML = `
            <div id="marca_anulada_compras" style="
                position: absolute; top: 35%; left: 5%; width: 90%;
                border: 5px solid #000; color: #000;
                font-size: 34px; font-weight: bold; text-align: center;
                transform: rotate(-20deg); background: rgba(255,255,255,0.9);
                padding: 10px 0; user-select: none; pointer-events: none; z-index: 10;
            ">ANULADA</div>
        `;
        contenedorPrint.insertAdjacentHTML('beforeend', selloHTML);

        // 2. Cambiamos el botón inferior para que se vuelva gris y diga "❌ ANULADA"
        if (btnAnular) {
            btnAnular.style.display = "block";
            btnAnular.style.background = "#888"; // Gris de desactivado
            btnAnular.innerText = "❌ ANULADA";
            btnAnular.removeAttribute("onclick"); // Le quitamos la función para que ya no haga nada
        }
    } else {
        // Si el ticket está sano y salvo, el botón vuelve a la normalidad
        if (btnAnular) {
            btnAnular.style.display = "block";
            btnAnular.style.background = "#dc3545"; // Rojo vivo
            btnAnular.innerText = "🗑️ ANULAR";
            btnAnular.setAttribute("onclick", `anularCompraAdmin('${c.id}')`);
        }
    }
}
function navVisorCompras(dir) { if (visorComprasIndices.length === 0) return; currentVisorCompraPos = Math.max(0, Math.min(visorComprasIndices.length - 1, currentVisorCompraPos + dir)); renderVisorCompraActiva(); }


// Analisis de Compras (Excel)
let datosComprasActuales = [];
function abrirHistorialCompras() {
    document.getElementById('modal_analisis_compras').style.display = 'flex';
    let hoy = new Date(); let h30 = new Date(); h30.setDate(hoy.getDate() - 30);
    let form = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    if(!document.getElementById('filtro_compra_inicio').value) { document.getElementById('filtro_compra_inicio').value = form(h30); document.getElementById('filtro_compra_fin').value = form(hoy); }
    cargarDatosAnalisisCompras();
}
function cerrarModalAnalisisCompras() { document.getElementById('modal_analisis_compras').style.display = 'none'; }
function cargarDatosAnalisisCompras() {
    let inicio = document.getElementById('filtro_compra_inicio').value; 
    let fin = document.getElementById('filtro_compra_fin').value; 
    let tbody = document.getElementById('body_analisis_compras');
    tbody.innerHTML = '<tr><td colspan="5" style="text-align:center;">Cargando...</td></tr>';

    db.collection("compras").orderBy("id", "desc").get().then(qs => {
        let total = 0; let html = ''; datosComprasActuales = [];
        let dI = inicio ? new Date(inicio + "T00:00:00").getTime() : 0; 
        let dF = fin ? new Date(fin + "T23:59:59").getTime() : Infinity;
        
        qs.forEach(doc => {
            let data = doc.data(); let dDate = new Date(data.id).getTime();
            if(dDate >= dI && dDate <= dF && data.sucursal === sucursalActual) {
                datosComprasActuales.push(data); 
                let m = parseFloat(data.total) || 0; total += m;
                let lst = (data.detalles || data.items || []).map(d => `${d.can}x ${d.nom}`).join(", ");
                
                // Dibujamos la fila NORMAL (sin el botón rojo, porque ese ya está en el visor)
                html += `<tr><td>${data.fecha}</td><td>${data.proveedor || 'General'}</td><td>${(data.detalles||data.items||[]).length} items</td><td style="text-align:right;">$${m.toFixed(2)}</td><td>${lst.substring(0,30)}...</td></tr>`;
            }
        });
        
        tbody.innerHTML = html || '<tr><td colspan="5" style="text-align:center;">Vacio</td></tr>'; 
        document.getElementById('total_analisis_compras').innerText = total.toFixed(2);
    }).catch(e => tbody.innerHTML = `<tr><td colspan="5">Error</td></tr>`);
}
function exportarComprasExcel() {
    if(datosComprasActuales.length === 0) return alert("Vacio");
    let csv = "\uFEFFFECHA,HORA,PROVEEDOR,METODO PAGO,TOTAL INVERTIDO,DETALLE\n";
    datosComprasActuales.forEach(c => { let lst = (c.detalles || c.items || []).map(d => `${d.can}x ${d.nom}`).join(" | "); csv += `"${c.fecha}","${c.hora}","${c.proveedor || 'General'}","${c.metodo || ''}","${(c.total||0).toFixed(2)}","${lst}"\n`; });
    let blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' }); let url = URL.createObjectURL(blob); let link = document.createElement("a"); link.setAttribute("href", url); link.setAttribute("download", `Compras_${Date.now()}.csv`); document.body.appendChild(link); link.click(); document.body.removeChild(link);
}

// ====================================================================
// === BUSCADOR GLOBAL Y ESCÁNER (CÁMARA) ===
// ====================================================================
let timerBusquedaModal; let ultimoTextoBuscado = null; 
function abrirBuscador() { document.getElementById('modalBuscar').style.display = 'block'; document.getElementById('b_input').value = ''; ultimoTextoBuscado = null; searchResultsList = []; focusSearchIndex = 0; buscarProductos(); setTimeout(() => document.getElementById('b_input').focus(), 100); }
function buscarProductos() { 
    clearTimeout(timerBusquedaModal);
    timerBusquedaModal = setTimeout(() => {
        let txt = document.getElementById('b_input').value.toLowerCase(); 
        
        // 🛑 ELIMINAMOS el bloqueo que causaba el "efecto fantasma" al buscar lo mismo dos veces
        ultimoTextoBuscado = txt; 
        
        let terms = txt.split(/%|\s+/).filter(t => t.trim() !== ""); 
        searchResultsList = []; 
        let codigos = Object.keys(inv);
        
        for(let i = 0; i < codigos.length; i++) {
            let cod = codigos[i]; 
            let pOriginal = inv[cod]; 
            if (!pOriginal) continue;
            
            let match = terms.every(t => (String(cod).toLowerCase() + " " + String(pOriginal.nom || '').toLowerCase()).includes(t));
            
            if(terms.length === 0 || match) { 
                
                // 🌟 MAGIA MAESTRO-ESPEJO: Detectamos si es variante y jalamos los datos del Jefe
                let pMaestro = (pOriginal.grupo && inv[pOriginal.grupo]) ? inv[pOriginal.grupo] : pOriginal;
                
                // Armamos el resultado inyectándole siempre el Precio y Stock más fresco
                searchResultsList.push({
                    ...pOriginal, // Trae el nombre y la foto del espejo
                    cod: cod,
                    pv: pMaestro.pv !== undefined ? pMaestro.pv : pOriginal.pv, // Precio Real
                    stock: pMaestro.stock !== undefined ? pMaestro.stock : pOriginal.stock, // Stock Real
                    cos: pMaestro.cos !== undefined ? pMaestro.cos : pOriginal.cos // Costo Real
                }); 
                
                if (searchResultsList.length >= 50) break; 
            } 
        }
        
        focusSearchIndex = searchResultsList.length > 0 ? 0 : -1; 
        if (typeof renderTablaBuscador === 'function') renderTablaBuscador();
    }, 200); 
}
function renderTablaBuscador() {
    document.getElementById('b_resultados').innerHTML = searchResultsList.map((p, i) => {
        let bg = i === focusSearchIndex ? 'background:#e0f0ff; border-left: 4px solid var(--p);' : '';
        let stockLimpio = parseFloat(Number(getVirtualStock(p)).toFixed(3));
        
        return `<tr onclick="seleccionarBusqueda('${p.cod}')" style="cursor:pointer; ${bg}">
            <td>${i === focusSearchIndex ? '👉 ' : ''}${p.cod}</td>
            <td class="celda-nombre"><b>${p.nom}</b></td>
            <td style="text-align:center;">${stockLimpio}</td>
            <td style="text-align:right;">$${(p.pv||0).toFixed(2)}</td>
        </tr>`;
    }).join('') || '<tr><td colspan="4" style="text-align:center; padding:15px;">Vacio</td></tr>'; 
}
function seleccionarBusqueda(cod) { 
    if (tabActual === 'c-tab') { document.getElementById('modalBuscar').style.display = 'none'; document.getElementById('c_cod').value = cod; handleCompraScan({key:'Enter'}); } 
    else { cerrarModales(); if (tabActual === 'v-tab') { document.getElementById('v_cod').value = cod; handleVenta({key:'Enter'}); } else if (tabActual === 'pro-tab') { document.getElementById('pr_cod').value = cod; verificarProdPromo(); } else if (tabActual === 'k-tab') { document.getElementById('k_comp_cod').value = cod; } }
}



let html5QrcodeScannerPrincipal = null;
window.camaraModoContinuo = window.camaraModoContinuo ?? false;
let _procesandoLecturaCamara = false;
let _ultimoInputDestinoCamara = 'v_cod';

window.toggleCamaraModoContinuo = function(activo) {
    window.camaraModoContinuo = Boolean(activo);
};

window.abrirEscanerCamara = function(destinoInputId = 'v_cod') {
    _ultimoInputDestinoCamara = destinoInputId;
    _procesandoLecturaCamara = false;

    // ==========================================
    // 🧹 1. BARREDORA: MATAMOS CUALQUIER CÁMARA ABIERTA
    // ==========================================
    if (typeof apagarCamaraCiego === 'function') {
        try { apagarCamaraCiego(); } catch(e){}
    }
    if (html5QrcodeScannerPrincipal) {
        try { html5QrcodeScannerPrincipal.stop(); } catch(e){}
        html5QrcodeScannerPrincipal = null;
    }

    // ==========================================
    // 🖼️ 2. CONSTRUCCIÓN DE LA PANTALLA
    // ==========================================
    let modal = document.getElementById('modal-camara-ventas');
    if (!modal) {
        modal = document.createElement('div');
        modal.id = 'modal-camara-ventas';
        modal.innerHTML = `
            <div style="background:white; padding:15px; border-radius:10px; width:95%; max-width:400px; text-align:center;">
                <h3 style="margin-top:0; color:#333;">📷 Escanea el Código</h3>
                <div id="lector-qr-ventas" style="width:100%; min-height:250px; background:#000; margin-bottom:10px;"></div>

                <label style="display:flex; align-items:center; justify-content:center; gap:8px; margin-bottom:12px; cursor:pointer; font-size:14px; color:#222; font-weight:600;">
                    <input type="checkbox" id="chk-camara-continua" onchange="toggleCamaraModoContinuo(this.checked)">
                    <span>🔁 Reabrir cámara tras Enter (hasta detener)</span>
                </label>
                
                <div id="log-celular" style="background:#f8d7da; color:#721c24; font-size:12px; padding:10px; margin-bottom:15px; text-align:left; border-radius:5px; word-wrap:break-word;">
                    Limpiando hardware...
                </div>

                <button onclick="cerrarEscanerCamara()" style="padding:15px 20px; background:#dc3545; color:white; border:none; border-radius:5px; font-weight:bold; cursor:pointer; width:100%;">Cancelar y Cerrar</button>
            </div>
        `;
        document.body.appendChild(modal);
    }

    const chkContinuo = document.getElementById('chk-camara-continua');
    if (chkContinuo) {
        chkContinuo.checked = Boolean(window.camaraModoContinuo);
    }

    modal.style.cssText = 'display:flex !important; position:fixed; top:0; left:0; width:100vw; height:100vh; background:rgba(0,0,0,0.9); z-index:999999; flex-direction:column; justify-content:center; align-items:center;';

    let log = document.getElementById('log-celular');
    log.innerHTML = "⏳ Ventana lista. Encendiendo motor...<br>";

    // ==========================================
    // 🚀 3. ENCENDIDO SEGURO
    // ==========================================
    setTimeout(() => {
        try {
            html5QrcodeScannerPrincipal = new Html5Qrcode("lector-qr-ventas");
            
            html5QrcodeScannerPrincipal.start(
                { facingMode: "environment" }, 
                {
                    fps: 15,
                    qrbox: { width: 250, height: 150 },
                    formatsToSupport: [ 
                        Html5QrcodeSupportedFormats.EAN_13, 
                        Html5QrcodeSupportedFormats.EAN_8, 
                        Html5QrcodeSupportedFormats.CODE_128,
                        Html5QrcodeSupportedFormats.UPC_A
                    ]
                },
                (codigoDetectado) => {
                    if (_procesandoLecturaCamara) return;
                    _procesandoLecturaCamara = true;

                    if (navigator.vibrate) navigator.vibrate(80);

                    const seguirAbierta = Boolean(window.camaraModoContinuo);
                    cerrarEscanerCamara({ mantenerModoContinuo: seguirAbierta });
                    
                    let input = document.getElementById(destinoInputId);
                    if (input) {
                        input.value = codigoDetectado;
                        input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
                        input.dispatchEvent(new KeyboardEvent('keypress', { key: 'Enter', bubbles: true }));
                        input.dispatchEvent(new KeyboardEvent('keyup', { key: 'Enter', bubbles: true }));
                    }

                    if (seguirAbierta) {
                        setTimeout(() => {
                            if (window.camaraModoContinuo) {
                                window.abrirEscanerCamara(_ultimoInputDestinoCamara);
                            } else {
                                _procesandoLecturaCamara = false;
                            }
                        }, 700);
                    } else {
                        _procesandoLecturaCamara = false;
                    }
                },
                (error) => { /* Silenciar estática */ }
            ).then(() => {
                log.innerHTML += "✅ ¡Cámara conectada con éxito!<br>";
                log.style.background = "#d4edda";
                log.style.color = "#155724";
            }).catch(err => {
                _procesandoLecturaCamara = false;
                log.innerHTML += `<br><b>🚨 ERROR:</b> ${err}`;
            });
        } catch (e) {
            _procesandoLecturaCamara = false;
            log.innerHTML += `<br><b>💥 ERROR FATAL:</b> ${e}`;
        }
    }, 600); 
};

window.cerrarEscanerCamara = function(opts = {}) {
    if (!opts.mantenerModoContinuo) {
        window.camaraModoContinuo = false;
        _procesandoLecturaCamara = false;
        const chkContinuo = document.getElementById('chk-camara-continua');
        if (chkContinuo) chkContinuo.checked = false;
    }

    let modal = document.getElementById('modal-camara-ventas');
    if (modal) modal.style.display = 'none';
    
    if (html5QrcodeScannerPrincipal) {
        const scannerActual = html5QrcodeScannerPrincipal;
        html5QrcodeScannerPrincipal = null;
        scannerActual.stop().catch(() => {});
    }
};
// ==========================================
// 🛑 APAGADO DE EMERGENCIA AL SALIR / RECARGAR
// ==========================================
window.addEventListener('beforeunload', () => {
    if (html5QrcodeScannerPrincipal) {
        try { html5QrcodeScannerPrincipal.stop(); } catch(e){}
    }
    if (typeof apagarCamaraCiego === 'function') {
        try { apagarCamaraCiego(); } catch(e){}
    }
});

// ====================================================================
// === TECLADO GLOBAL (ATAJOS Y NAVEGACIÓN) ===
// ====================================================================
function focoCobro(e, nextId) {
    if (e.key === 'Enter') {
        e.preventDefault(); e.stopPropagation(); 
        
        let selectMetodo = document.getElementById('m_metodo');
        let metodo = selectMetodo ? selectMetodo.value : '';

        // Si presionas Enter desde el monto
        if (nextId === 'add') {
            // 💳 Si es Tarjeta, interceptamos el salto y enfocamos los botones
            if (metodo === 'Tarjeta') {
                let divBotones = document.getElementById('div_botones_terminal');
                if (divBotones && divBotones.style.display !== 'none') {
                    // Busca el primer botón que no esté oculto
                    let primerBotonVisible = Array.from(divBotones.querySelectorAll('button')).find(b => b.style.display !== 'none');
                    if (primerBotonVisible) {
                        primerBotonVisible.focus();
                        return; // 🛑 Detenemos aquí, ya no cobra directo
                    }
                }
            }
            
            // Si no es tarjeta, cobra de forma normal
            if(typeof window.agregarPagoVenta === 'function') window.agregarPagoVenta(); 
        } 
        else { 
            let n = (e.target.id === 'm_metodo' && metodo === 'Crédito') ? 'm_cliente_select' : nextId; 
            let el = document.getElementById(n); 
            if (el) { el.focus(); if (el.select) el.select(); } 
        }
    }
}
function focoC(e, nextId, prevId) {
    // Detecta Enter tanto en PC como en teclados virtuales de celular
    let isEnter = (e.key === 'Enter' || e.keyCode === 13 || e.which === 13);
    let isDown = (e.key === 'ArrowDown' || e.keyCode === 40);
    let isUp = (e.key === 'ArrowUp' || e.keyCode === 38);

    if (isEnter || isDown) {
        if (isDown && e.target.tagName === 'SELECT') return; 
        e.preventDefault(); // 🛑 Detiene el salto automático del celular
        
        if (isEnter && nextId === 'add') {
            if (typeof manualAddToList === 'function') {
                manualAddToList();
            }
        } else if (nextId !== 'add') { 
            let n = document.getElementById(nextId); 
            if (n) { 
                n.focus(); 
                if (n.select) n.select(); 
            } 
        }
    } else if (isUp && prevId) {
        if (e.target.tagName === 'SELECT') return; 
        e.preventDefault(); 
        let p = document.getElementById(prevId); 
        if (p) { 
            p.focus(); 
            if (p.select) p.select(); 
        }
    }
}
function focoCajaEnter(e, nextId) {
    if (e.key === 'Enter') {
        e.preventDefault(); 
        if (e.target.id === 'caja_codigo') buscarProdCaja();
        if (nextId === 'btn_agregar_caja') agregarCajaACarrito(); 
        else { let n = document.getElementById(nextId); if (n) { n.focus(); n.select(); } }
    }
}




window.toggleMayoreo = function() {
    forceWholesale = !forceWholesale; 
    let st = document.getElementById('v_mayoreo_status'); 
    if(st) { 
        st.innerText = forceWholesale ? "MAYOREO: ACTIVADO" : "MAYOREO: DESACTIVADO"; 
        st.style.background = forceWholesale ? "var(--warning)" : "#444"; 
        st.style.color = forceWholesale ? "#000" : "#bbb"; 
    } 
    window.renderV(); 
};

window.onkeydown = (e) => { 
    if(usuarioActual === "") return;
    if (e.key === 'F1') { e.preventDefault(); let btn = document.getElementById('btn_v-tab'); if (btn && window.getComputedStyle(btn).display !== 'none') btn.click(); return; }
    if (e.key === 'F2') { e.preventDefault(); let btn = document.getElementById('btn_c-tab'); if (btn && window.getComputedStyle(btn).display !== 'none') btn.click(); return; }
    if (e.key === 'F3') { e.preventDefault(); let btn = document.getElementById('btn_i-tab'); if (btn && window.getComputedStyle(btn).display !== 'none') btn.click(); return; }

    if (document.getElementById('modalBuscar').style.display === 'block') {
        if (e.key === 'ArrowDown') { e.preventDefault(); if (focusSearchIndex < searchResultsList.length - 1) { focusSearchIndex++; renderTablaBuscador(); } return; }
        if (e.key === 'ArrowUp') { e.preventDefault(); if (focusSearchIndex > 0) { focusSearchIndex--; renderTablaBuscador(); } return; }
        if (e.key === 'Enter') { e.preventDefault(); if (focusSearchIndex >= 0 && focusSearchIndex < searchResultsList.length) seleccionarBusqueda(searchResultsList[focusSearchIndex].cod); return; }
    }
    if (document.getElementById('modalPausadas').style.display === 'block') {
        if (e.key === 'ArrowDown') { e.preventDefault(); if (focusPausadaIndex < pausadasFiltradas.length - 1) { focusPausadaIndex++; renderTablaPausadas(); } return; }
        if (e.key === 'ArrowUp') { e.preventDefault(); if (focusPausadaIndex > 0) { focusPausadaIndex--; renderTablaPausadas(); } return; }
        if (e.key === 'Enter') { e.preventDefault(); if (pausadasFiltradas.length > 0) retomarVenta(pausadasFiltradas[focusPausadaIndex].idx); else cerrarModales(); return; }
    }

    let algunModalAbierto = document.querySelector('.modal[style*="display: block"]') || document.querySelector('.modal[style*="display: flex"]');
    
    // Lista Ventas
    if (tabActual === 'v-tab' && carV.length > 0 && !algunModalAbierto) {
        let aId = document.activeElement.id; let aTag = document.activeElement.tagName;
        if (aId === 'v_cod' || aTag === 'BODY') {
            if (e.key === 'ArrowDown') { e.preventDefault(); if (focusVentaIndex < carV.length - 1) focusVentaIndex++; window.renderV(); return; }
            if (e.key === 'ArrowUp') { e.preventDefault(); if (focusVentaIndex > 0) focusVentaIndex--; window.renderV(); return; }
            if (e.key === 'Delete') { 
    e.preventDefault(); 
    if (focusVentaIndex >= 0 && focusVentaIndex < carV.length && confirm(`⚠️ ¿Eliminar "${carV[focusVentaIndex].nom}"?`)) { 
        borrarArticuloVenta(focusVentaIndex);
    } 
    return; 
}
            if (e.key === '+' || e.key === '-') {
                e.preventDefault(); let tIdx = focusVentaIndex > -1 ? focusVentaIndex : carV.length - 1;
                if (e.key === '+') { carV[tIdx].can++; window.renderV(); } 
                else if (carV[tIdx].can > 1) { carV[tIdx].can--; window.renderV(); } 
                else if (confirm(`⚠️ ¿Quitar "${carV[tIdx].nom}"?`)) { carV.splice(tIdx, 1); if (focusVentaIndex >= carV.length) focusVentaIndex = carV.length - 1; window.renderV(); }
                return;
            }
        }
    }
    
    // Lista Compras
    if (tabActual === 'c-tab' && carC.length > 0 && !algunModalAbierto) {
        let aId = document.activeElement.id; let aTag = document.activeElement.tagName;
        if (aId === 'c_cod' || aId === 'c_cant' || aTag === 'BODY') {
            if (e.key === 'ArrowDown') { e.preventDefault(); if (focusCompraIndex < carC.length - 1) focusCompraIndex++; renderC(); return; }
            if (e.key === 'ArrowUp') { e.preventDefault(); if (focusCompraIndex > 0) focusCompraIndex--; renderC(); return; }
            if (e.key === 'Delete') { e.preventDefault(); if (focusCompraIndex >= 0 && focusCompraIndex < carC.length && confirm(`⚠️ ¿Eliminar "${carC[focusCompraIndex].nom}"?`)) { carC.splice(focusCompraIndex, 1); if (focusCompraIndex >= carC.length) focusCompraIndex = carC.length - 1; renderC(); } return; }
            if (e.key === '+' || e.key === '-') {
                e.preventDefault(); let tIdx = focusCompraIndex > -1 ? focusCompraIndex : carC.length - 1;
                if (e.key === '+') { carC[tIdx].can++; renderC(); } 
                else if (carC[tIdx].can > 1) { carC[tIdx].can--; renderC(); } 
                else if (confirm(`⚠️ ¿Quitar "${carC[tIdx].nom}"?`)) { carC.splice(tIdx, 1); if (focusCompraIndex >= carC.length) focusCompraIndex = carC.length - 1; renderC(); }
                return;
            }
        }
    }

    // Lista Inventario
    if (tabActual === 'i-tab' && currentInvKeys.length > 0 && !algunModalAbierto) {
        let aId = document.activeElement.id; let aTag = document.activeElement.tagName;
        if (aId === 'buscar_inv' || aTag === 'BODY') {
            if (e.key === 'ArrowDown') { e.preventDefault(); if (focusInvIndex < currentInvKeys.length - 1) focusInvIndex++; renderTablaInventario(); asegurarVisibilidadFila(); return; }
            if (e.key === 'ArrowUp') { e.preventDefault(); if (focusInvIndex > 0) focusInvIndex--; renderTablaInventario(); asegurarVisibilidadFila(); return; }
            if (e.key === 'Enter') { e.preventDefault(); if (focusInvIndex >= 0 && focusInvIndex < currentInvKeys.length) abrirEditar(currentInvKeys[focusInvIndex]); return; }
            if (e.key === '+') { e.preventDefault(); if (focusInvIndex >= 0 && focusInvIndex < currentInvKeys.length) abrirAjusteStock(currentInvKeys[focusInvIndex]); return; }
        }
    }

    // Modales Específicos
    if (document.getElementById('modalTicket').style.display === 'block') { 
        if (e.key === 'Enter') { e.preventDefault(); cerrarModales(); return; }
        if (e.key.toLowerCase() === 'p' || e.key === '+') { e.preventDefault(); imprimirTicket('ticket_print_area'); return; }
    }
    if (document.getElementById('modalVisor').style.display === 'block') { 
        if (e.key === 'Enter') { e.preventDefault(); cerrarModales(); return; }
        if (e.key === 'ArrowRight') { e.preventDefault(); navVisor(1); return; }
        if (e.key === 'ArrowLeft') { e.preventDefault(); navVisor(-1); return; }
        if (e.key.toLowerCase() === 'p') { e.preventDefault(); imprimirTicket('visor_print_area'); return; }
        if (e.key === 'Delete') { e.preventDefault(); anularVentaVisor(); return; }
    }
    if (document.getElementById('modalPromoAgotada').style.display === 'block') { if (e.key === 'Enter') { e.preventDefault(); cerrarModales(); return; } }
    if (document.getElementById('modalMovimiento').style.display === 'block') { if (e.key === 'Enter') { e.preventDefault(); guardarMovimiento(); return; } }
    
    // Producto No Encontrado
    let modalNoEncontrado = document.getElementById('modalProdNoEncontrado');
    if (modalNoEncontrado && (modalNoEncontrado.style.display === 'block' || modalNoEncontrado.style.display === 'flex')) {
        if (e.key === 'Enter') { e.preventDefault(); irARegistrarProdVenta(); return; } 
        else if (e.key === 'Escape') { e.preventDefault(); cerrarModalNoEncontrado(); return; }
    }

    // Teclas Globales
    if(e.key === 'F12') { e.preventDefault(); if(document.getElementById('v-tab').style.display === 'block') abrirCobro(); if(document.getElementById('c-tab').style.display === 'block') finalizarCompra(); }
    if(e.key === 'F9' && document.getElementById('v-tab').style.display === 'block') { e.preventDefault(); abrirVisorTickets(); }
    if(e.key === 'F8') { e.preventDefault(); preguntarPausar(); }
    if(e.key === 'F7') { e.preventDefault(); if(document.getElementById('v-tab').style.display === 'block') abrirPausadas(); }
    if(e.key === 'F4') { e.preventDefault(); window.toggleMayoreo(); }
    if(e.key === 'F10') { e.preventDefault(); abrirBuscador(); }
    if(e.key === 'Escape') { cerrarModales(); }
};

// ====================================================================
// === UTILIDADES VISUALES ===
// ====================================================================
function asegurarVisibilidadFila() {
    const fila = document.querySelector('tr[style*="background:#e0f0ff"]');
    if (fila) fila.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
}

window.addEventListener('keydown', function(e) {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        setTimeout(() => {
            let lista = document.getElementById('v_lista');
            if (lista && lista.offsetParent !== null && typeof focusVentaIndex !== 'undefined') {
                let filaEnfocada = lista.children[focusVentaIndex];
                if (filaEnfocada) filaEnfocada.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
            }
        }, 50);
    }
});

setInterval(() => {
    let vVisible = document.getElementById('v_lista') && document.getElementById('v_lista').offsetWidth > 0;
    let cVisible = document.getElementById('c_lista_tab') && document.getElementById('c_lista_tab').offsetWidth > 0;

    // Solo bloqueamos el scroll del fondo si estamos en la pantalla de ventas o compras para evitar rebotes
    if (vVisible || cVisible) {
        document.body.classList.add('bloquear-scroll');
    } else {
        document.body.classList.remove('bloquear-scroll');
    }
}, 500);



// ====================================================================
// === FUNCIONES ADAPTADAS PARA EL BUSCADOR DE COMPRA POR CAJA 📦 ===
// ====================================================================

// 1. FILTRAR LAS SUGERENCIAS EN TIEMPO REAL MIENTRAS ESCRIBES
function filtrarBusquedaCaja(e) {
    // Evitamos que las teclas de navegación activen la búsqueda innecesariamente
    if(e && (e.key === 'ArrowDown' || e.key === 'ArrowUp' || e.key === 'Enter')) return; 

    let txt = document.getElementById('caja_codigo').value.trim().toLowerCase();
    let sug = document.getElementById('caja_sugerencias');
    
    // Si el buscador está vacío, escondemos el panel
    if (txt.length === 0) {
        sug.style.display = 'none';
        return;
    }

    // 🧠 MAGIA: Separamos lo que escribes por espacios para buscar término por término
    let terminos = txt.split(/%|\s+/).filter(t => t.trim() !== "");
    let llaves = Object.keys(inv);
    let filtrados = [];

    for (let i = 0; i < llaves.length; i++) {
        let cod = llaves[i];
        let p = inv[cod];
        if (!p) continue;

        // Juntamos código y nombre en un solo texto para que busque en ambos simultáneamente
        let searchTarget = String(cod).toLowerCase() + " " + String(p.nom || '').toLowerCase();
        
        // Exigimos que TODOS los pedazos de palabras escritos estén en el producto, sin importar el orden
        let match = terminos.every(t => searchTarget.includes(t));
        
        if (match) {
            filtrados.push({ codigo: cod, nom: p.nom, piezas: p.md || 12, iva: p.iva || 0 });
            // Subimos el límite a 15 sugerencias para que tengas mejor visibilidad
            if (filtrados.length >= 15) break; 
        }
    }

    if (filtrados.length === 0) {
        sug.innerHTML = '<div style="padding:10px; color:#999; font-size:14px; text-align:center;">❌ No se encontró el producto</div>';
        sug.style.display = 'block';
        return;
    }

    let html = '';
    filtrados.forEach(p => {
        // Escudo de seguridad por si el nombre trae comillas simples (ej. "Gansito 1/2")
        let nomSeguro = (p.nom || '').replace(/'/g, "\\'"); 

        html += `<div onclick="seleccionarProductoCaja('${p.codigo}', '${nomSeguro}', ${p.piezas}, ${p.iva})" 
                     style="padding:10px; cursor:pointer; border-bottom:1px solid #eee; font-size:14px; color:#333; text-align:left;"
                     onmouseover="this.style.background='#f0f8ff'" 
                     onmouseout="this.style.background='white'">
                     <strong>${p.codigo}</strong> - ${p.nom}
                 </div>`;
    });

    sug.innerHTML = html;
    sug.style.display = 'block';
}

// 2. AUTOCOMPLETAR LOS CAMPOS CUANDO ELIGES UN PRODUCTO DE LA LISTA
function seleccionarProductoCaja(codigo, nombre, piezas, impuesto) {
    let p = inv[codigo] || {}; // 🔥 Rescatamos toda la info del catálogo
    
    document.getElementById('caja_codigo').value = codigo;
    document.getElementById('caja_nombre_prod').innerText = "✅ " + nombre;
    document.getElementById('caja_piezas').value = piezas;
    document.getElementById('caja_impuesto').value = impuesto;
    document.getElementById('caja_sugerencias').style.display = 'none';
    
    // 🔥 Cargamos su Precio de Venta y Ganancia reales que tenías guardados
    document.getElementById('caja_pv').value = parseFloat(p.pv || 0).toFixed(2);
    document.getElementById('caja_gan').value = p.gan || 30;
    
    // Saltamos automáticamente a la cantidad
    document.getElementById('caja_cantidad').focus();
    document.getElementById('caja_cantidad').select();
    
    // Forzamos el recálculo
    if (typeof calcularCaja === 'function') calcularCaja();
}
// ====================================================================
// === MÓDULO DE KARDEX DE INVENTARIO 📊 ===
// ====================================================================

// Registrar un movimiento en el Kardex (Función Interna Maestro)
window.registrarEnKardex = function(productoCod, productoNom, tipoMov, cantidad, precio, costo, stockAntes, stockDespues, sucursalInyectada = null) {
    
    // 🌟 1. IDENTIFICAR LA SUCURSAL EXACTA
    let sucKardex = sucursalInyectada ? sucursalInyectada : String(typeof sucursalActual !== 'undefined' ? sucursalActual : 'Matriz').replace(/📍/g, '').trim();

    // 🌟 MAGIA MAESTRO-ESPEJO: El Escudo Definitivo
    let pOriginal = inv[productoCod] || {};
    let esEspejo = pOriginal.grupo && inv[pOriginal.grupo];
    let codigoFinal = esEspejo ? pOriginal.grupo : productoCod;
    
    if (esEspejo && (tipoMov === "EDICIÓN" || tipoMov === "AJUSTE")) {
        let pMaestro = inv[codigoFinal];
        let stockMaestro = 0;
        if (pMaestro.stock && typeof pMaestro.stock === 'object') {
            stockMaestro = parseFloat(pMaestro.stock[sucKardex]) || 0; 
        } else {
            stockMaestro = parseFloat(pMaestro.stock) || parseFloat(pMaestro.existencia) || parseFloat(pMaestro.can) || 0;
        }
        stockAntes = stockMaestro;
        stockDespues = stockMaestro;
    }

    // 🛡️ REDONDEO QUIRÚRGICO: Evitamos la "basura matemática" de JavaScript y los guiones vacíos
    let c_cantidad = parseFloat(parseFloat(cantidad || 0).toFixed(3)) || 0;
    let c_stockAntes = parseFloat(parseFloat(stockAntes || 0).toFixed(3)) || 0;
    let c_stockDespues = parseFloat(parseFloat(stockDespues || 0).toFixed(3)) || 0;
    
    let c_precio = parseFloat(parseFloat(precio || 0).toFixed(2)) || 0;
    let c_costo = parseFloat(parseFloat(costo || 0).toFixed(2)) || 0;

    let idKardex = Date.now() + Math.floor(Math.random() * 1000);
    let nuevoRegistro = {
        id: idKardex,
        timestamp: Date.now(),
        fecha: (typeof getFechaLocal === 'function' ? getFechaLocal() : new Date().toISOString().split('T')[0]),
        hora: new Date().toLocaleTimeString(),
        
        // 🚀 GUARDAMOS EN LA BÓVEDA DEL MAESTRO
        codigo: codigoFinal, 
        nombre: productoNom || "Producto Desconocido", 
        tipo: tipoMov,
        
        // 📸 FOTOGRAFÍAS CORREGIDAS A 3 DECIMALES
        cantidad: c_cantidad,
        stock_antes: c_stockAntes,
        stock_despues: c_stockDespues,
        
        // 💸 DINERO CORREGIDO A 2 DECIMALES
        precio: c_precio,
        costo: c_costo,
        
        sucursal: sucKardex, 
        cajero: (typeof usuarioActual !== 'undefined' ? usuarioActual : "Admin")
    };

    // ☁️ 🚀 SUBIDA A POCKETBASE (El Motor Principal)
    if (typeof pb !== 'undefined') {
        (async () => {
            try {
                let kardexNube = { 
                    doc_id: String(idKardex),
                    data: nuevoRegistro
                };
                await pb.collection("kardex").create(kardexNube);
            } catch(e) {
                console.warn("❌ Error guardando Kardex en PocketBase:", e);
            }
        })();
    }

    // ☁️ SUBIDA A FIREBASE (Como Respaldo si aún lo usas)
    if (typeof db !== 'undefined') {
        db.collection("kardex").doc(String(idKardex)).set(nuevoRegistro).catch(e => console.error("❌ Error guardando Kardex en Nube:", e));
    }
};

// =========================================================================
// 📊 RENDERIZADO PASIVO DEL KARDEX (NO ALTERA PESTAÑAS)
// =========================================================================
// 1. INICIALIZAR LA MEMORIA TEMPORAL DEL KARDEX
/// Inicia completamente limpio al abrir la página para no saturar Chrome
window.historialKardex = []; 

window.renderKardex = async function() {
    try {
        // 1. Poblar selector de sucursales
        let selectSuc = document.getElementById('kardex_sucursal');
        let sucursalesSeguras = (typeof listaSucursales !== 'undefined' && Array.isArray(listaSucursales)) 
            ? listaSucursales 
            : [];

        if (selectSuc && (selectSuc.innerHTML === "" || selectSuc.options.length <= 1)) {
            selectSuc.innerHTML = '<option value="">📍 Todas las Sucursales</option>' + 
                sucursalesSeguras.map(s => `<option value="${s}">📍 ${s}</option>`).join('');
        }

        let tbody = document.getElementById('kardex_tabla_body');
        if (tbody) {
            tbody.innerHTML = '<tr><td colspan="10" style="text-align:center; padding:20px; color:#0d6efd;">⏳ Ordenando historial...</td></tr>';
        }

        // 2. Leemos siempre de la BD local para asegurar el orden correcto
        if (window.dbLocal && dbLocal.kardex) {
            let kardexLocal = await dbLocal.kardex.toArray();
            
            // 🌟 EL SÚPER ORDENADOR: Combina Fecha y Hora correctamente
            kardexLocal.sort((a, b) => {
                const extraerTiempo = (reg) => {
                    // 1er intento: Timestamp numérico puro
                    if (reg.timestamp && !isNaN(Number(reg.timestamp))) {
                        return Number(reg.timestamp);
                    }
                    
                    // 2do intento: UNIR FECHA Y HORA (Aquí estaba el bug)
                    let textoFecha = "";
                    if (reg.fecha && reg.hora) {
                        textoFecha = `${reg.fecha} ${reg.hora}`; // Ej: "2026-10-28 11:13:29 a.m."
                    } else if (reg.fecha) {
                        textoFecha = String(reg.fecha);
                    } else if (reg.hora) {
                        textoFecha = String(reg.hora);
                    }
                    
                    if (textoFecha) {
                        textoFecha = textoFecha.trim();
                        let esTarde = textoFecha.toLowerCase().includes('p.m.') || textoFecha.toLowerCase().includes('pm');
                        let esManana = textoFecha.toLowerCase().includes('a.m.') || textoFecha.toLowerCase().includes('am');
                        
                        if (esTarde || esManana) {
                            try {
                                let textoLimpio = textoFecha.replace(/a\.?m\.?/i, '').replace(/p\.?m\.?/i, '').trim();
                                let partes = textoLimpio.split(' ');
                                
                                if (partes.length >= 2) {
                                    let fechaPart = partes[0]; 
                                    let horaPart = partes[1].split(':');
                                    
                                    let horas = parseInt(horaPart[0], 10) || 0;
                                    let mins = parseInt(horaPart[1], 10) || 0;
                                    let secs = parseInt(horaPart[2], 10) || 0;
                                    
                                    if (esTarde && horas < 12) horas += 12;
                                    if (esManana && horas === 12) horas = 0;
                                    
                                    let fechaISO = `${fechaPart}T${horas.toString().padStart(2, '0')}:${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
                                    let tiempoReal = new Date(fechaISO).getTime();
                                    if (!isNaN(tiempoReal)) return tiempoReal;
                                }
                            } catch (e) {}
                        } else {
                            let tiempoReal = new Date(textoFecha).getTime();
                            if (!isNaN(tiempoReal)) return tiempoReal;
                        }
                    }
                    
                    // 3er intento: Fallback de PocketBase
                    if (reg.created) return new Date(reg.created).getTime();
                    
                    return 0; // Hasta el final si no tiene nada
                };

                // Orden cronológico exacto (del más nuevo al más viejo)
                return extraerTiempo(b) - extraerTiempo(a);
            });
            
            window.historialKardex = kardexLocal;
        }

        // 3. Filtrar y pintar en pantalla
        if (typeof window.filtrarKardex === 'function') {
            window.filtrarKardex();
        }
        
    } catch (error) {
        console.error("❌ Error en renderKardex:", error);
    }
};

window.kardexLimite = 200; // Arranca con los 200 que ya tienes en local

// Botón "+ Cargar 50+"
window.cargarMasKardex = async function() {
    const btn = document.getElementById('btn_kardex_cargar_mas');
    if (btn) {
        btn.disabled = true;
        btn.innerText = '⏳ Cargando 50 más...';
    }
    try {
        window.kardexLimite += 50;

        // Consulta directamente a PocketBase con el nuevo límite
        const res = await pb.collection('kardex').getList(1, window.kardexLimite, {
            sort: '-created'
        });

        // Normalizamos los registros (porque los campos vienen dentro de i.data)
        const registros = res.items.map(i => ({
            ...(i.data || {}),
            id: i.id,
            doc_id: i.doc_id || i.id,
            created: i.created,
            updated: i.updated,
            stock_antes: i.stock_antes ?? i.data?.stock_antes,
            stock_despues: i.stock_despues ?? i.data?.stock_despues
        }));

        // Los guardamos en la lista en memoria y en dbLocal si existe
        if (window.dbLocal && dbLocal.kardex) {
            await dbLocal.kardex.bulkPut(registros);
        }
        window.historialKardex = registros;

        if (typeof window.filtrarKardex === 'function') {
            window.filtrarKardex();
        }
    } catch (error) {
        console.error('❌ Error al cargar más Kardex:', error);
    } finally {
        if (btn) {
            btn.disabled = false;
            btn.innerText = '➕ Cargar 50+';
        }
    }
};

// Función para buscar un código o texto directamente en PocketBase (si no aparece en local)
window.buscarKardexEnNube = async function(texto) {
    const q = String(texto || '').trim();
    if (!q || typeof pb === 'undefined') return;
    try {
        const res = await pb.collection('kardex').getList(1, 100, {
            filter: `data ~ "${q.replace(/"/g, '\\"')}"`,
            sort: '-created'
        });
        const encontrados = res.items.map(i => ({
            ...(i.data || {}),
            id: i.id,
            doc_id: i.doc_id || i.id,
            created: i.created,
            updated: i.updated,
            stock_antes: i.stock_antes ?? i.data?.stock_antes,
            stock_despues: i.stock_despues ?? i.data?.stock_despues
        }));

        if (encontrados.length > 0 && window.dbLocal && dbLocal.kardex) {
            await dbLocal.kardex.bulkPut(encontrados);
        }
        return encontrados;
    } catch (e) {
        console.error('❌ Error buscando en PocketBase:', e);
        return [];
    }
};

// =========================================================================
// 🕒 MOTOR DE NORMALIZACIÓN Y PARSEO CRONOLÓGICO DE KARDEX
// =========================================================================
function parsearFechaHoraKardex(reg) {
    if (!reg) return 0;
    if (reg.created) return new Date(reg.created).getTime();
    if (reg.timestamp && !isNaN(reg.timestamp)) return Number(reg.timestamp);

    let f = String(reg.fecha || '1970-01-01').trim();
    let h = String(reg.hora || '00:00:00').trim().toLowerCase();

    // Normalizar formato DD/MM/YYYY a YYYY-MM-DD
    if (f.includes('/')) {
        let p = f.split('/');
        if (p.length === 3 && p[2].length === 4) {
            f = `${p[2]}-${p[1].padStart(2, '0')}-${p[0].padStart(2, '0')}`;
        }
    }

    // Normalizar formato 12 horas (a.m. / p.m.) a formato militar de 24 horas
    if (h.includes('m')) {
        let esPM = h.includes('p.m.') || h.includes('pm');
        let soloNumeros = h.replace(/[^0-9:]/g, '');
        let partesH = soloNumeros.split(':');
        let horas = parseInt(partesH[0], 10) || 0;
        let minutos = partesH[1] || '00';
        let segundos = partesH[2] || '00';

        if (esPM && horas < 12) horas += 12;
        if (!esPM && horas === 12) horas = 0;
        h = `${String(horas).padStart(2, '0')}:${minutos}:${segundos}`;
    }

    let dt = new Date(`${f}T${h}`);
    return isNaN(dt.getTime()) ? 0 : dt.getTime();
}
// ====================================================================
// 📊 CARGA INTELIGENTE DE KARDEX (CON CANDADO Y TOPE SEGURO)
// ====================================================================
let isCargandoKardex = false;

window.cargarHistorialKardex = async function() {
    if (isCargandoKardex) return;
    isCargandoKardex = true;

    console.log("☁️ Descargando historial de Kardex reciente (Modo Unificado)...");
    try {
        // 1. Purga automática en IndexedDB de registros mellizos (los que entraron con id = pb_id o envueltos en .data)
        if (window.dbLocal && dbLocal.kardex) {
            try {
                const todosLocal = await dbLocal.kardex.toArray();
                const idsABorrar = [];
                const normalizadosParaGuardar = new Map();

                for (const reg of todosLocal) {
                    if (!reg) continue;
                    const tieneEnvoltorioCrudo = reg.data && typeof reg.data === 'object';
                    const norm = window.normalizarRegistroKardex(reg, !reg.sync_pendiente);
                    if (!norm) continue;

                    // Si el registro estaba guardado bajo un pb_id distinto de su doc_id canónico, borramos la llave vieja
                    if (String(reg.id) !== String(norm.id) || tieneEnvoltorioCrudo) {
                        idsABorrar.push(reg.id);
                    }

                    const existente = normalizadosParaGuardar.get(norm.id);
                    if (!existente || existente.sync_pendiente !== true) {
                        normalizadosParaGuardar.set(norm.id, norm);
                    }
                }

                if (idsABorrar.length > 0) {
                    await dbLocal.kardex.bulkDelete(idsABorrar);
                    await dbLocal.kardex.bulkPut(Array.from(normalizadosParaGuardar.values()));
                    console.log(`🧹 Limpieza Kardex IndexedDB: ${idsABorrar.length} registro(s) mellizos unificados.`);
                }
            } catch (eClean) {
                console.warn("⚠️ Aviso limpiando caché local de Kardex:", eClean);
            }
        }

        // 2. Descarga reciente desde PocketBase filtrada por negocio_id
        const miNeg = window.obtenerNegocioIdActual();
        const filtroNeg = miNeg ? `negocio_id = "${String(miNeg).replace(/"/g, '\\"')}"` : '';

        let mapaDescarga = new Map();
        let pagina = 1;
        let totalPaginas = 1;

        while (pagina <= totalPaginas && pagina <= 2) {
            let opciones = { sort: '-created', requestKey: null };
            if (filtroNeg) opciones.filter = filtroNeg;

            let res = await pb.collection('kardex').getList(pagina, 500, opciones);
            totalPaginas = res.totalPages;

            res.items.forEach(r => {
                const d = window.normalizarRegistroKardex(r, true);
                if (d && !mapaDescarga.has(d.id)) {
                    mapaDescarga.set(d.id, d);
                }
            });
            pagina++;
        }

        let listaSegura = Array.from(mapaDescarga.values());

        if (window.dbLocal && dbLocal.kardex && listaSegura.length > 0) {
            const pendientesLocales = await dbLocal.kardex
                .filter(k => k && (k.sync_pendiente === true || k.calculado_local === true))
                .toArray()
                .catch(() => []);

            const mapaLocalProt = new Map();
            pendientesLocales.forEach(k => {
                const norm = window.normalizarRegistroKardex(k, false);
                if (norm) mapaLocalProt.set(norm.id, norm);
            });

            const loteParaDisco = listaSegura.filter(d => !mapaLocalProt.has(String(d.id)));
            if (loteParaDisco.length > 0) {
                await dbLocal.kardex.bulkPut(loteParaDisco);
            }

            const idsEnNube = new Set(listaSegura.map(d => String(d.id)));
            const soloLocales = Array.from(mapaLocalProt.values()).filter(k => !idsEnNube.has(String(k.id)));
            listaSegura = [
                ...soloLocales,
                ...listaSegura.map(d => mapaLocalProt.get(String(d.id)) || d)
            ];
        }

        listaSegura.sort((a, b) => (b._ts || 0) - (a._ts || 0));
        window.historialKardex = listaSegura.slice(0, 1000);
        kardexIndexado = null;
        window.kardexIndexado = null;

        console.log(`📊 Historial de Kardex listo. Registros activos en RAM: ${window.historialKardex.length}`);

        if (typeof window.recalcularKardexCalculadoLocal === 'function') {
            await window.recalcularKardexCalculadoLocal();
        }

        if (typeof filtrarKardex === 'function' && typeof tabActual !== 'undefined' && (tabActual === 'k-tab' || tabActual === 'kardex')) {
            filtrarKardex();
        }
    } catch (error) {
        console.error("⚠️ Error descargando historial de Kardex:", error);
    } finally {
        isCargandoKardex = false;
    }
};

// ====================================================================
// === 🚚 MÓDULO UNIFICADO: TRANSFERENCIAS Y RECEPCIONES 📥 ===
// ====================================================================

// ---------------------------------------------------------
// 1. ENVIAR MERCANCÍA (SALIDAS)
// ---------------------------------------------------------
function abrirTransferencia() { 
    carT = []; 
    document.getElementById('t_cod').value = ''; 
    document.getElementById('t_origen').value = sucursalActual; 
    document.getElementById('t_destino').value = ''; 
    document.getElementById('modalTransfer').style.display = 'block'; 
    renderT(); 
    setTimeout(() => document.getElementById('t_cod').focus(), 100); 
}

function filtrarBusquedaTransferencia(e) {
    if(e && (e.key === 'ArrowDown' || e.key === 'ArrowUp' || e.key === 'Enter')) return; 
    let inputTransf = document.getElementById('t_cod');
    if(!inputTransf) return;
    
    let texto = inputTransf.value.toLowerCase().trim();
    let contenedor = document.getElementById('t_sugerencias');

    if (texto.length < 2) { contenedor.style.display = 'none'; return; }

    let terminos = texto.split(' ').filter(t => t.trim() !== '');
    let html = ''; let limite = 0;
    let sucursalOrigen = document.getElementById('t_origen') ? document.getElementById('t_origen').value : sucursalActual;

    for (let cod in inv) {
        let prod = inv[cod];
        if (!prod) continue;

        let nombreLower = String(prod.nom || '').toLowerCase();
        let codLower = String(cod).toLowerCase();

        // Buscador Inteligente: Coincide sin importar el orden de las palabras
        let coincide = terminos.every(termino => nombreLower.includes(termino) || codLower.includes(termino));

        if (coincide && limite < 15) {
            let stockDisponible = prod.stock ? (prod.stock[sucursalOrigen] || 0) : 0;
            let colorStock = stockDisponible > 0 ? '#28a745' : '#dc3545'; 

            html += `<div style="padding:10px; border-bottom:1px solid #eee; cursor:pointer; color:#333; display:flex; justify-content:space-between;" 
                          onmousedown="seleccionarProdTransferencia('${cod}')" 
                          onmouseover="this.style.background='#e0f0ff'" 
                          onmouseout="this.style.background='white'">
                        <div><b>${prod.nom}</b><br><small style="color:#888;">Cód: ${cod}</small></div>
                        <div style="text-align:right; font-size:12px;">
                            <span style="color:#888;">Stock en ${sucursalOrigen}:</span><br>
                            <b style="color:${colorStock}; font-size:14px;">${stockDisponible}</b>
                        </div>
                     </div>`;
            limite++;
        }
    }
    contenedor.innerHTML = html === '' ? `<div style="padding:10px; color:#888; text-align:center;">No se encontraron productos</div>` : html;
    contenedor.style.display = 'block';
}

function seleccionarProdTransferencia(cod) {
    let input = document.getElementById('t_cod');
    input.value = cod;
    document.getElementById('t_sugerencias').style.display = 'none'; 
    addTransferToList(); 
    setTimeout(() => { input.value = ''; input.focus(); }, 100);
}

function addTransferToList() { 
    let codOriginal = document.getElementById('t_cod').value.trim(); 
    let cant = parseFloat(document.getElementById('t_cant').value)||1; 
    
    if(!inv[codOriginal]) return alert("❌ Producto no existe."); 
    
    // 🌟 MAGIA MAESTRO-ESPEJO: Detectamos si depende de un Jefe
    let pOriginal = inv[codOriginal];
    let codMaestro = (pOriginal.grupo && inv[pOriginal.grupo]) ? pOriginal.grupo : codOriginal;
    let pMaestro = inv[codMaestro];

    if(pMaestro.tipo === 'kit') return alert("❌ Transfiera los componentes base del kit, no el kit armado."); 
    if(cant <= 0) return; 
    
    // Buscamos si el producto MAESTRO ya está en la lista para solo sumarle
    let idx = carT.findIndex(x => String(x.cod) === String(codMaestro)); 
    if(idx > -1) { 
        carT[idx].can += cant; 
    } else { 
        let cBase = pMaestro.cos || 0; 
        let cReal = cBase * (1 + (pMaestro.iva||0)/100); 
        // Agregamos al carrito usando los datos del Jefe absoluto
        carT.push({ cod: codMaestro, nom: pMaestro.nom, can: cant, cReal: cReal }); 
    } 
    document.getElementById('t_cod').value = ''; 
    document.getElementById('t_cant').value = '1'; 
    document.getElementById('t_cod').focus(); 
    renderT(); 
}

// Si llega algo extra que no estaba en el paquete original
function addExtraToRecepcion() { 
    let codOriginal = document.getElementById('r_proc_cod').value.trim(); 
    let can = parseFloat(document.getElementById('r_proc_cant').value)||1; 
    
    if(!inv[codOriginal]) return alert("❌ Código no existe en catálogo."); 
    
    // 🌟 MAGIA MAESTRO-ESPEJO EN RECEPCIÓN
    let pOriginal = inv[codOriginal];
    let codMaestro = (pOriginal.grupo && inv[pOriginal.grupo]) ? pOriginal.grupo : codOriginal;
    let pMaestro = inv[codMaestro];

    if(pMaestro.tipo === 'kit') return alert("❌ No se pueden recibir kits armados, escanea las piezas sueltas."); 
    if(can <= 0) return; 
    
    let idx = carR.findIndex(x => String(x.cod) === String(codMaestro)); 
    if(idx > -1) { 
        carR[idx].can_rec += can; 
    } else { 
        let cBase = pMaestro.cos || 0; 
        let cReal = cBase * (1 + (pMaestro.iva||0)/100); 
        // Se anota con can = 0 (no lo mandaron) pero can_rec = can (sí llegó)
        carR.push({ cod: codMaestro, nom: pMaestro.nom, can: 0, can_rec: can, cReal: cReal }); 
    } 
    document.getElementById('r_proc_cod').value = ''; 
    document.getElementById('r_proc_cant').value = '1'; 
    document.getElementById('r_proc_cod').focus(); 
    renderR(); 
}

function renderT() { 
    let tArt = 0, tVal = 0, ori = document.getElementById('t_origen').value; 
    document.getElementById('t_lista_tab').innerHTML = carT.map((x, i) => { 
        let sub = x.can * x.cReal; 
        tArt += x.can; tVal += sub; 
        let stOri = (inv[x.cod].stock && inv[x.cod].stock[ori]) || 0; 
        let alertClass = stOri < x.can ? 'style="color:red; font-weight:bold;"' : ''; 
        return `<tr>
            <td>${x.nom}<br><small ${alertClass}>Stock actual en ${ori}: ${stOri}</small></td>
            <td><input type="number" value="${x.can}" style="width:60px; text-align:center;" onchange="carT[${i}].can=parseFloat(this.value)||1; renderT()"></td>
            <td style="color:var(--s); font-weight:bold;">$${x.cReal.toFixed(2)}</td>
            <td>$${sub.toFixed(2)}</td>
            <td><button style="background:var(--danger); color:white; border:none; padding:5px 10px; border-radius:5px; cursor:pointer;" onclick="carT.splice(${i},1);renderT()">✕</button></td>
        </tr>`; 
    }).join(''); 
    document.getElementById('t_total_art').innerText = tArt; 
    document.getElementById('t_total_val').innerText = tVal.toFixed(2); 
}

window.ejecutarTransferencia = function() { 
    try {
        let elemOri = document.getElementById('t_origen') || document.getElementById('traspaso_desde') || document.getElementById('m_origen');
        let elemDes = document.getElementById('t_destino') || document.getElementById('traspaso_hacia') || document.getElementById('m_destino');

        let ori = elemOri ? elemOri.value : "";
        let des = elemDes ? elemDes.value : "";
        
        let oriLimpio = String(ori || "").replace(/📍/g, '').trim();
        let desLimpio = String(des || "").replace(/📍/g, '').trim();
        
        if (!desLimpio) return alert("⚠️ Por favor selecciona la sucursal de destino (HACIA:).");
        if (!oriLimpio) return alert("⚠️ Por favor selecciona la sucursal de origen (DESDE:).");
        if (oriLimpio === desLimpio) return alert("❌ El Origen y el Destino no pueden ser iguales."); 
        if (typeof carT === 'undefined' || !carT || carT.length === 0) return alert("❌ El carrito de envíos está vacío."); 
        
        if (!confirm(`📦 ¿Confirmas el envío de mercancía desde ${oriLimpio} hacia ${desLimpio}?`)) return; 
        
        let idEnvio = Date.now();
        
        carT.forEach(x => { 
            let codigoProducto = x.cod || x.id;
            let pOriginal = (typeof inv !== 'undefined' && inv[codigoProducto]) ? inv[codigoProducto] : {};
            let codMaestro = (pOriginal.grupo && inv && inv[pOriginal.grupo]) ? pOriginal.grupo : codigoProducto;
            let pMaestro = (typeof inv !== 'undefined' && inv[codMaestro]) ? inv[codMaestro] : pOriginal;

            if (!pMaestro.stock || typeof pMaestro.stock !== 'object') {
                let stockAntiguo = parseFloat(pMaestro.stock) || 0;
                pMaestro.stock = {}; 
                pMaestro.stock['Matriz'] = stockAntiguo;
            }
            
            let stockAntesReal = parseFloat(pMaestro.stock[oriLimpio]) || 0;
            let cantEnviar = parseFloat(x.can || x.cantidad || 1);
            let stockDespuesReal = parseFloat((stockAntesReal - cantEnviar).toFixed(3));
            
            // Ajuste en la memoria local
            pMaestro.stock[oriLimpio] = stockDespuesReal; 
            
            // 🌟 ESCUDO ANTI-SOBREESCRITURA (En segundo plano ⚡)
            if (typeof pb !== 'undefined' && codMaestro) { 
                (async () => {
                    try {
                        let idBuscar = String(codMaestro);
                        let pNube = await pb.collection('inventario').getFirstListItem(`doc_id="${idBuscar}"`);
                        
                        if (pNube.data) {
                            if (!pNube.data.stock) pNube.data.stock = {};
                            
                            // Restamos a lo que tenga la nube en este instante
                            pNube.data.stock[oriLimpio] = (parseFloat(pNube.data.stock[oriLimpio]) || 0) - cantEnviar;
                            pNube.data.updatedAt = Date.now();
                            
                            await pb.collection('inventario').update(pNube.id, pNube);
                        }
                    } catch(e) { console.warn("Fallo PB background en traspaso", e); }
                })();
            } else if (typeof db !== 'undefined' && db.collection) {
                (async () => {
                    try {
                        let docSnap = await db.collection("inventario").doc(String(codMaestro)).get();
                        if (docSnap.exists) {
                            let pNube = docSnap.data();
                            
                            // Restamos a lo que tenga Firebase en este instante
                            if (pNube.stock && typeof pNube.stock === 'object') {
                                pNube.stock[oriLimpio] = (parseFloat(pNube.stock[oriLimpio]) || 0) - cantEnviar;
                            } else if (pNube.inv_sucursales && typeof pNube.inv_sucursales === 'object') {
                                pNube.inv_sucursales[oriLimpio] = (parseFloat(pNube.inv_sucursales[oriLimpio]) || 0) - cantEnviar;
                            } else if (pNube.can !== undefined) {
                                pNube.can -= cantEnviar;
                            }
                            
                            await db.collection("inventario").doc(String(codMaestro)).set(pNube);
                        }
                    } catch(e) { console.warn("Fallo FB background en traspaso", e); }
                })();
            }
            
            if (typeof registrarEnKardex === 'function') {
                registrarEnKardex(codMaestro, x.nom || "Producto", "TRANSFERENCIA (SALIDA)", -cantEnviar, parseFloat(pMaestro.pv) || parseFloat(pOriginal.pv) || 0, parseFloat(x.cReal) || parseFloat(pMaestro.cos) || parseFloat(pOriginal.cos) || 0, stockAntesReal, stockDespuesReal, oriLimpio);
            }
            x.cod = codMaestro;
        }); 
        
        let elTotalVal = document.getElementById('t_total_val') || document.getElementById('lbl_costo_lote');
        let elTotalArt = document.getElementById('t_total_art') || document.getElementById('lbl_total_articulos');

        let nuevaTransferencia = { 
            id: idEnvio, 
            fecha: new Date().toLocaleString(), 
            origen: oriLimpio, 
            destino: desLimpio, 
            items: [...carT], 
            valor: elTotalVal ? elTotalVal.innerText : "$0.00", 
            total_art: elTotalArt ? elTotalArt.innerText : String(carT.length),
            estado: 'pendiente', 
            obs: '' 
        };
        
        if (typeof transferencias === 'undefined') window.transferencias = [];
        transferencias.push(nuevaTransferencia); 
        
        try { localStorage.setItem("pos_precision_v6", JSON.stringify(inv)); } catch(e) {}
        try { localStorage.setItem("pos_transferencias_v6", JSON.stringify(transferencias)); } catch(e) {}
        
        if (typeof db !== 'undefined' && db.collection) {
            db.collection("transferencias").doc(String(idEnvio)).set(nuevaTransferencia).catch(e => console.error("Error al subir:", e));
        }

        alert(`✅ Envío creado exitosamente. Notificado a ${desLimpio}.`); 
        
        carT = []; 
        if (typeof renderCarT === 'function') renderCarT();
        if (typeof renderTraspaso === 'function') renderTraspaso();
        if (typeof renderI === 'function') renderI(); 
        if (typeof actualizarContadorRecepciones === 'function') actualizarContadorRecepciones(); 

        document.querySelectorAll('.modal, .w3-modal').forEach(m => {
            if (m.style.display === 'block' || m.style.display === 'flex') m.style.display = 'none';
        });

    } catch (err) {
        alert("⚠️ Hubo un detalle al procesar la transferencia:\n" + err.message);
    }
};
// ---------------------------------------------------------
// 2. RECIBIR MERCANCÍA (ENTRADAS - 2 PASOS)
// ---------------------------------------------------------
function actualizarContadorRecepciones() { 
    let contador = document.getElementById('lbl_recepciones_count');
    if (contador && typeof transferencias !== 'undefined') {
        contador.innerText = transferencias.filter(t => t.destino === sucursalActual && t.estado === 'pendiente').length; 
    }
}

// PASO A: Abre la lista general de transferencias pendientes




// REEMPLAZO 1: renderListaRecepciones (Escudo contra paquetes corruptos)
function renderListaRecepciones() {
    let tbody = document.getElementById('r_lista_pendientes');
    if (!tbody) return;

    // Volvemos a filtrar por seguridad
    pendientesTrans = transferencias.filter(t => t.destino === sucursalActual && (t.estado === 'pendiente' || t.estado === 'Pendiente'));

    if (pendientesTrans.length === 0) {
        tbody.innerHTML = '<tr><td colspan="5" style="text-align:center; padding:20px; color:#888;">No hay envíos pendientes</td></tr>';
        return;
    }

    tbody.innerHTML = pendientesTrans.map((t, i) => {
        let isFocused = (i === focusRecepcionIndex);
        let bgRow = isFocused ? 'background:#e0f0ff; border-left: 4px solid var(--orange);' : '';
        
        // 🛡️ Extracción de ID ABSOLUTAMENTE SEGURA
        let idReal = t.id || t.doc_id || t.folio || "Error_Ghost_" + i;
        
        let fechaReal = t.fecha ? String(t.fecha).split(',')[0] : "Sin fecha";
        let montoReal = parseFloat(t.valor || t.monto || 0).toFixed(2);
        let origenReal = t.origen || t.emisor || 'Desconocido';
        
       return `<tr style="cursor:pointer; ${bgRow}" onclick="iniciarRecepcion('${idReal}')">
            <td>${isFocused ? '👉 ' : ''}${fechaReal}<br><small style="color:#aaa">ID: ${String(idReal).replace('Error_Ghost_', 'Corrupto ')}</small></td>
            <td><b>${origenReal}</b></td>
            <td style="color:var(--s); font-weight:bold;">$${montoReal}</td>
            <td><span style="background:var(--warning); color:#000; padding:3px 6px; border-radius:4px; font-size:10px; font-weight:bold">PENDIENTE</span></td>
            <td>
                <div style="display: flex; gap: 5px; align-items: stretch; justify-content: flex-start;">
                    <button tabindex="-1" style="background:var(--orange); color:white; border:none; padding:8px 15px; border-radius:5px; cursor:pointer; font-weight:bold;" onclick="event.stopPropagation(); iniciarRecepcion('${idReal}')">
                        Recibir
                    </button>
                    <button onclick="event.stopPropagation(); borrarRecepcion('${idReal}', ${i})" style="background: var(--danger, #dc3545); color: white; border: none; padding: 8px 12px; border-radius: 5px; cursor: pointer; display: flex; align-items: center; justify-content: center;" title="Borrar recepción">
                        🗑️
                    </button>
                </div>
            </td>
        </tr>`;
    }).join('');
}

// REEMPLAZO 2: iniciarRecepcion (Evita que el sistema colapse si el paquete no tiene productos)
function iniciarRecepcion(id) { 
    if (String(id).includes("Error_Ghost")) {
        return alert("❌ Este es un paquete vacío o dañado de pruebas anteriores. Por favor, bórralo con el botón rojo del basurero.");
    }

    let t = transferencias.find(x => String(x.id) === String(id) || String(x.doc_id) === String(id)); 
    if(!t) return alert("❌ No se encontró la transferencia."); 
    
    idTransferenciaActual = id; 
    
    // 🛡️ PARACAÍDAS: Si por algún motivo t.items está vacío, creamos una lista vacía para que ".map" no explote
    let itemsSeguros = Array.isArray(t.items) ? t.items : [];
    carR = itemsSeguros.map(item => ({...item, can_rec: item.can || item.cantidad || 1})); 
    
    document.getElementById('r_proc_folio').innerText = t.id || id; 
    document.getElementById('r_proc_obs').value = ""; 
    document.getElementById('r_proc_cod').value = ""; 
    
    cerrarModales(); 
    document.getElementById('modalProcesarRecepcion').style.display = 'block'; 
    renderR(); 
}

// REEMPLAZO 3: borrarRecepcion (Asegura la eliminación del registro fantasma tanto local como en la nube)
window.borrarRecepcion = function(idRecepcion, indiceGhost) {
    if (!confirm("⚠️ ¿Estás seguro de que deseas eliminar este paquete?")) return;

    // 1. Limpieza Local (Memoria RAM y Disco Duro)
    if (typeof pendientesTrans !== 'undefined') {
        if (String(idRecepcion).includes("Error_Ghost")) {
            pendientesTrans.splice(indiceGhost, 1);
        } else {
            pendientesTrans = pendientesTrans.filter(t => String(t.id) !== String(idRecepcion) && String(t.doc_id) !== String(idRecepcion));
        }
    }
    
    if (typeof transferencias !== 'undefined') {
        transferencias = transferencias.filter(t => String(t.id) !== String(idRecepcion) && String(t.doc_id) !== String(idRecepcion));
        try { localStorage.setItem("pos_transferencias_v6", JSON.stringify(transferencias)); } catch(e){}
    }

    // 2. Limpieza en la Nube (Solo si no es fantasma)
    if (typeof db !== 'undefined' && !String(idRecepcion).includes("Error_Ghost")) {
        // Intentamos borrar mediante Firebase (PikaPod Adapter)
        db.collection("transferencias").doc(String(idRecepcion)).delete().catch(e => {
            // Si el adaptador falla, usamos el puente directo a PikaPod
            if(typeof pb !== 'undefined') {
                pb.collection("transferencias").getFirstListItem(`doc_id="${idRecepcion}" || id="${idRecepcion}"`)
                .then(record => pb.collection("transferencias").delete(record.id))
                .catch(err => console.log("El paquete ya no existe en la nube."));
            }
        });
    }

    alert("🗑️ Recepción eliminada correctamente.");
    
    // 3. Refrescamos la pantalla
    if (typeof renderListaRecepciones === 'function') renderListaRecepciones(); 
    if (typeof actualizarContadorRecepciones === 'function') actualizarContadorRecepciones();
};



// 1. Variables globales para la navegación con teclado
let focusRecepcionIndex = 0;
let pendientesTrans = [];

// PASO A: Abre la lista de transferencias y la enfoca
function abrirModalRecepciones() { 
    pendientesTrans = transferencias.filter(t => t.destino === sucursalActual && t.estado === 'pendiente'); 
    focusRecepcionIndex = 0; // Reinicia el cursor
    cerrarModales(); 
    document.getElementById('modalListRecepciones').style.display = 'block'; 
    renderListaRecepciones(); // Nueva función optimizada para teclado
}



// Modificamos la tabla de recibo para que puedas bajar con las flechas
function renderR() { 
    document.getElementById('r_proc_lista_tab').innerHTML = carR.map((x, i) => {
        let alertColor = x.can !== x.can_rec ? 'background:#fff3cd;' : ''; 
        return `<tr style="${alertColor}">
            <td><small style="color:#888">${x.cod}</small></td>
            <td><b>${x.nom}</b></td>
            <td style="color:#888; font-weight:bold; text-align:center;">${x.can}</td>
            <td>
                <input type="number" id="r_input_${i}" value="${x.can_rec}" style="width:70px; font-weight:bold; color:var(--p); text-align:center;" 
                onchange="carR[${i}].can_rec=parseFloat(this.value)||0; renderR(); setTimeout(()=>document.getElementById('r_input_${i}').focus(), 50);"
                onkeydown="navegarCantidadesRecepcion(event, ${i})">
            </td>
            <td><button tabindex="-1" style="background:var(--danger); color:white; border:none; padding:4px 8px; border-radius:4px; cursor:pointer;" onclick="carR.splice(${i},1);renderR()">✕</button></td>
        </tr>`;
    }).join(''); 
}

// El motor para saltar entre las casillas de "Cantidad Recibida"
function navegarCantidadesRecepcion(e, i) {
    if (e.key === 'ArrowDown' || e.key === 'Enter') {
        e.preventDefault();
        // Si hay una fila abajo, salta a ella. Si es la última, salta de regreso al buscador.
        if (i < carR.length - 1) document.getElementById('r_input_' + (i + 1)).focus();
        else document.getElementById('r_proc_cod').focus();
    } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        // Si hay fila arriba, salta. Si es la primera, salta al buscador.
        if (i > 0) document.getElementById('r_input_' + (i - 1)).focus();
        else document.getElementById('r_proc_cod').focus();
    }
}
// ====================================================================
// 📥 CONFIRMAR RECEPCIÓN (CON ESCUDO ANTI-SOBREESCRITURA PB/FB)
// ====================================================================
window.confirmarRecepcion = async function() { 
    try {
        let tIndex = transferencias.findIndex(x => x.id === idTransferenciaActual); 
        if(tIndex === -1) return alert("❌ No se encontró la transferencia actual."); 
        
        let trans = transferencias[tIndex];
        let oriLimpio = trans.origen;

        if(!confirm("📥 ¿Confirmar el ingreso físico a tu inventario?")) return; 
        
        let detallesFaltantes = []; 

        for (let x of carR) { 
            let pO = inv[x.cod] || {};
            if(!pO.stock) pO.stock = {}; 
            
            let cantEnviada = parseFloat(x.can) || 0;
            let cantRecibidaTotal = parseFloat(x.can_rec) || 0;
            let faltante = parseFloat((cantEnviada - cantRecibidaTotal).toFixed(3));

            let stockAntesReal = parseFloat(pO.stock[sucursalActual]) || 0;
            let stockDespuesReal = parseFloat((stockAntesReal + cantRecibidaTotal).toFixed(3));
            
            let stockAntesOrigen = parseFloat(pO.stock[oriLimpio]) || 0;
            let stockDespuesOrigen = parseFloat((stockAntesOrigen + faltante).toFixed(3));

            // Ajuste Local (Memoria pantalla)
            if(cantRecibidaTotal > 0) pO.stock[sucursalActual] = stockDespuesReal; 
            if(faltante > 0) pO.stock[oriLimpio] = stockDespuesOrigen;

            // KARDEX
            if(cantRecibidaTotal > 0 && typeof registrarEnKardex === 'function') {
                registrarEnKardex(x.cod, x.nom, "TRANSFERENCIA (ENTRADA)", cantRecibidaTotal, pO.pv || 0, x.cReal || pO.cos || 0, stockAntesReal, stockDespuesReal);
            }
            if(faltante > 0 && typeof registrarEnKardex === 'function') {
                registrarEnKardex(x.cod, x.nom, "DEVOLUCIÓN DE ENVÍO (FALTANTE)", faltante, pO.pv || 0, x.cReal || pO.cos || 0, stockAntesOrigen, stockDespuesOrigen, oriLimpio);
            }

            // 🌟 ESCUDO ANTI-SOBREESCRITURA (En segundo plano ⚡)
            if (typeof pb !== 'undefined' && x.cod) {
                (async () => {
                    try {
                        let idBuscar = String(x.cod);
                        // Buscamos por doc_id correcto
                        let pNube = await pb.collection('inventario').getFirstListItem(`doc_id="${idBuscar}"`);
                        
                        if (pNube.data) {
                            if (!pNube.data.stock) pNube.data.stock = {};
                            
                            if (cantRecibidaTotal > 0) {
                                pNube.data.stock[sucursalActual] = (parseFloat(pNube.data.stock[sucursalActual]) || 0) + cantRecibidaTotal;
                            }
                            if (faltante > 0) {
                                pNube.data.stock[oriLimpio] = (parseFloat(pNube.data.stock[oriLimpio]) || 0) + faltante;
                            }
                            
                            pNube.data.updatedAt = Date.now();
                            await pb.collection('inventario').update(pNube.id, pNube);
                        }
                    } catch (e) { console.warn("❌ Error sumando recepción en PB background:", e); }
                })();
            } else if (typeof db !== 'undefined' && x.cod) {
                (async () => {
                    try {
                        let docSnap = await db.collection("inventario").doc(String(x.cod)).get();
                        if (docSnap.exists) {
                            let pNube = docSnap.data();
                            if (!pNube.stock) pNube.stock = {};
                            
                            if (cantRecibidaTotal > 0) {
                                if (pNube.stock) pNube.stock[sucursalActual] = (parseFloat(pNube.stock[sucursalActual]) || 0) + cantRecibidaTotal;
                                else if (pNube.inv_sucursales) pNube.inv_sucursales[sucursalActual] = (parseFloat(pNube.inv_sucursales[sucursalActual]) || 0) + cantRecibidaTotal;
                            }
                            if (faltante > 0) {
                                if (pNube.stock) pNube.stock[oriLimpio] = (parseFloat(pNube.stock[oriLimpio]) || 0) + faltante;
                                else if (pNube.inv_sucursales) pNube.inv_sucursales[oriLimpio] = (parseFloat(pNube.inv_sucursales[oriLimpio]) || 0) + faltante;
                            }
                            
                            await db.collection("inventario").doc(String(x.cod)).set(pNube);
                        }
                    } catch (e) { console.warn("❌ Error sumando recepción en FB background:", e); }
                })();
            }
        } 
        
        trans.estado = 'completada'; 
        let elObs = document.getElementById('r_proc_obs');
        trans.obs = elObs ? elObs.value : ""; 
        trans.items_recibidos = [...carR]; 
        
        if (detallesFaltantes.length > 0) {
            trans.hay_mensaje_origen = true;
            trans.origen_enterado = false;
            trans.mensaje_origen = `⚠️ ATENCIÓN SUCURSAL ${oriLimpio}:\n\nLa sucursal ${sucursalActual} recibió tu envío (Folio: ${trans.id}), pero reportó que FALTÓ lo siguiente:\n${detallesFaltantes.join('\n')}\n\n✅ Este faltante ya fue regresado a tu inventario automáticamente.`;
        }

        try { localStorage.setItem("pos_precision_v6", JSON.stringify(inv)); } catch(e){}
        try { localStorage.setItem("pos_transferencias_v6", JSON.stringify(transferencias)); } catch(e){}
        
        if(typeof db !== 'undefined' && db.collection) {
            db.collection("transferencias").doc(String(idTransferenciaActual)).set(trans, { merge: true });
        }

        alert("✅ Recepción completada. El stock recibido se sumó a tu inventario y los faltantes regresaron al origen."); 
        
        if(typeof renderI === 'function') renderI(); 
        if(typeof cerrarModales === 'function') cerrarModales(); 
        else document.querySelectorAll('.modal, .w3-modal').forEach(m => m.style.display = 'none');

        if(typeof actualizarContadorRecepciones === 'function') actualizarContadorRecepciones(); 

    } catch (err) {
        alert("⚠️ Error al confirmar recepción:\n" + err.message);
    }
};

// ====================================================================
// === 🛑 MÓDULO DE CIERRE DE CAJA (CORTE Z / X) ======================
// ====================================================================


// 1. UTILIDAD: Convierte los milisegundos de forma segura
window.formatearParaInput = function(milisegundos) {
    try {
        let fecha = new Date(Number(milisegundos));
        if (isNaN(fecha.getTime())) return ""; // Si la fecha es inválida, no explota
        let tzoffset = fecha.getTimezoneOffset() * 60000; 
        return new Date(fecha.getTime() - tzoffset).toISOString().slice(0, 16);
    } catch(e) {
        return "";
    }
};


// 🌟 FUNCIÓN PARA ABRIR/CERRAR INGRESOS EXTRA (Asegúrate de que esté en tu app.js)
window.toggleDetalleIngresos = function() {
    let div = document.getElementById('cc_detalle_ingresos');
    if (div) {
        div.style.display = div.style.display === 'none' ? 'block' : 'none';
    }
};


// 1. FUNCIÓN CORREGIDA: abrirCorteCaja (Fecha y hora actual por defecto ⏰)
window.abrirCorteCaja = async function() { 
    let selectMenu = document.getElementById('cc_filtro_cajero');
    let inputInicio = document.getElementById('cc_fecha_inicio');
    let inputFin = document.getElementById('cc_fecha_fin');

    if(inputInicio) inputInicio.onchange = function() { window.calcularTotalesCorte(); };
    if(inputFin) inputFin.onchange = function() { window.calcularTotalesCorte(); };

    document.getElementById('modalCorteCaja').style.display = 'block';

    let divResultado = document.getElementById('cc_resultado_cuadre');
    let btnConfirmar = document.querySelector('.btn-final[style*="var(--danger)"]');
    
    if (divResultado) {
        divResultado.innerText = "⏳ Cargando datos locales y nube...";
        divResultado.style.background = "#e0f0ff";
        divResultado.style.color = "#007bff";
    }
    if (btnConfirmar) btnConfirmar.disabled = true;

    // 🚀 1. RESCATE DE DATOS LOCALES (ESCUDO ANTI-F5)
    try {
        if (window.dbLocal) {
            if (window.dbLocal.ventas) {
                let ventasLocales = await window.dbLocal.ventas.toArray();
                let mapaV = {};
                (window.ventas || []).forEach(v => mapaV[v.id] = v);
                ventasLocales.forEach(v => mapaV[v.id] = v);
                window.ventas = Object.values(mapaV);
            }
            if (window.dbLocal.movimientos) {
                let movsLocales = await window.dbLocal.movimientos.toArray();
                let mapaM = {};
                (window.movimientos || []).forEach(m => mapaM[m.id] = m);
                movsLocales.forEach(m => mapaM[m.id] = m);
                window.movimientos = Object.values(mapaM);
            }
        }
    } catch(e) { console.warn("Error leyendo disco local:", e); }

    // ☁️ 2. SINCRONIZACIÓN CON LA NUBE (POCKETBASE)
    try {
        if (typeof pb !== 'undefined' && navigator.onLine) {
            let recordsVentas = await pb.collection('ventas').getFullList({ requestKey: null });
            let mapaV = {};
            window.ventas.forEach(v => mapaV[v.id] = v);
            recordsVentas.forEach(r => { let v = r.data || r; v.id = v.id || r.id; mapaV[v.id] = v; });
            window.ventas = Object.values(mapaV);

            let recordsMovs = await pb.collection('movimientos').getFullList({ requestKey: null });
            let mapaM = {};
            window.movimientos.forEach(m => mapaM[m.id] = m);
            recordsMovs.forEach(r => { let m = r.data || r; m.id = m.id || r.id; mapaM[m.id] = m; });
            window.movimientos = Object.values(mapaM);
        }
    } catch(e) { console.warn("Modo offline o error de nube:", e); }
    
    if (btnConfirmar) btnConfirmar.disabled = false;

    // ARMAMOS LA LISTA DE CAJEROS
    let cajerosActivos = new Set();
    if (typeof ventas !== 'undefined' && Array.isArray(ventas)) {
        ventas.forEach(v => { if(v && v.cajero) cajerosActivos.add(v.cajero.trim()); });
    }
    if (typeof movimientos !== 'undefined' && Array.isArray(movimientos)) {
        movimientos.forEach(m => { if(m && m.cajero) cajerosActivos.add(m.cajero.trim()); });
    }
    if (typeof usuarioActual !== 'undefined' && usuarioActual && usuarioActual !== 'Admin') {
        cajerosActivos.add(usuarioActual.trim());
    }

    if(selectMenu) {
        let htmlCajeros = '<option value="">👤 Todos los cajeros</option>';
        [...cajerosActivos].forEach(c => htmlCajeros += `<option value="${c}">${c}</option>`);
        selectMenu.innerHTML = htmlCajeros;
        
        selectMenu.onchange = function() { window.calcularTotalesCorte(); };

        if (typeof usuarioActual !== 'undefined' && usuarioActual && usuarioActual !== 'Admin') {
            selectMenu.value = usuarioActual.trim();
        }
    }

    // FECHA / HORA SUGERIDA POR DEFECTO
    let ahoraMilisegundos = Date.now();
    let inicioSugerido = ahoraMilisegundos;
    let dHOY = new Date(); dHOY.setHours(0,0,0,0);
    let sucReal = typeof sucursalActual !== 'undefined' ? sucursalActual : 'Matriz';
    
    let ventasDeHoy = (window.ventas || []).filter(v => Number(v.id) >= dHOY.getTime() && v.sucursal === sucReal && !v.anulada);
    
    if(ventasDeHoy.length > 0) {
        inicioSugerido = Math.min(...ventasDeHoy.map(v => Number(v.id)));
    } else {
        inicioSugerido = dHOY.getTime();
    }

    if(inputInicio && typeof window.formatearParaInput === 'function') inputInicio.value = window.formatearParaInput(inicioSugerido);
    if(inputFin && typeof window.formatearParaInput === 'function') inputFin.value = window.formatearParaInput(ahoraMilisegundos);

    // 🚀 3. RENDERIZADO FINAL (Asegura que los datos ya están listos)
    if (typeof window.renderCorte === 'function') window.renderCorte();
    if (typeof window.calcularTotalesCorte === 'function') window.calcularTotalesCorte(); 
    
    setTimeout(() => {
        let primerBillete = document.querySelector('.calc-den');
        if(primerBillete) { primerBillete.focus(); primerBillete.select(); }
    }, 200);
};

// 2. FUNCIÓN: cambiarTipoCorte (Lógica inteligente unificada - SIN BOTONES FANTASMA)
window.cambiarTipoCorte = function() {
    try {
        let selectCajero = document.getElementById('cc_filtro_cajero');
        let cajeroSel = selectCajero ? selectCajero.value.trim() : "";
        let inputInicio = document.getElementById('cc_fecha_inicio');
        let inputFin = document.getElementById('cc_fecha_fin');

        let ahora = Date.now();
        
        if (cajeroSel !== "") {
            // SI HAY CAJERO: Buscamos su última venta después de su último corte
            let ultimoCorteId = 0;
            if (typeof historialCortesZ !== 'undefined') {
                let cortes = historialCortesZ.filter(c => c.cajero === cajeroSel);
                if (cortes.length > 0) ultimoCorteId = Math.max(...cortes.map(c => Number(c.id) || 0));
            }
            
            let sucLimpia = String(typeof sucursalActual !== 'undefined' ? sucursalActual : '').replace(/📍/g, '').trim();

let ventasFiltradas = ventas.filter(v => 
    Number(v.id) > ultimoCorteId && 
    (v.cajero && v.cajero.trim() === cajeroSel) && 
    String(v.sucursal || '').replace(/📍/g, '').trim() === sucLimpia && 
    !v.anulada
);
            let inicioSugerido = ahora;
            let idsValidos = ventasFiltradas.map(v => Number(v.id)).filter(id => !isNaN(id) && id > 0);
            
            if (idsValidos.length > 0) {
                inicioSugerido = Math.min(...idsValidos);
            } else {
                let d = new Date(); d.setHours(0,0,0,0);
                inicioSugerido = d.getTime();
            }

            if(inputInicio) inputInicio.value = window.formatearParaInput(inicioSugerido);
            if(inputFin) inputFin.value = window.formatearParaInput(ahora);

        } else {
            // SI SON TODOS LOS CAJEROS: Sugerimos el día completo (00:00 a 23:59)
            let d = new Date(); d.setHours(0,0,0,0);
            if(inputInicio) inputInicio.value = window.formatearParaInput(d.getTime());
            
            let dFin = new Date(); dFin.setHours(23,59,59,999);
            if(inputFin) inputFin.value = window.formatearParaInput(dFin.getTime());
        }

        window.calcularTotalesCorte();
    } catch (e) {
        console.error("Error ajustando fechas:", e);
        window.calcularTotalesCorte(); 
    }
};

window.calcularTotalesCorte = function() {
    try {
        let cajeroSel = document.getElementById('cc_filtro_cajero') ? document.getElementById('cc_filtro_cajero').value.trim() : "";
        let inputInicio = document.getElementById('cc_fecha_inicio');
        let inputFin = document.getElementById('cc_fecha_fin');

        let msInicio = inputInicio && inputInicio.value ? new Date(inputInicio.value).getTime() : 0;
        let msFin = inputFin && inputFin.value ? new Date(inputFin.value).getTime() : Infinity;

        if (isNaN(msInicio)) msInicio = 0;
        if (isNaN(msFin)) msFin = Infinity;

        let ef=0, ta=0, trans=0, cr=0, totalVentas=0;
        
        // 🛡️ FUSIÓN: Juntamos las ventas de HOY con las DESCAGADAS DE LA NUBE
        let mapaVentas = {};
        (window.ventas || []).forEach(v => { if(v && v.id) mapaVentas[v.id] = v; });
        (window.ventasHistoricasTemporales || []).forEach(v => { if(v && v.id) mapaVentas[v.id] = v; });
        let todasLasVentas = Object.values(mapaVentas);
        
        todasLasVentas.forEach(v => {
            let cumpleCajero = (cajeroSel === "" || (v.cajero && v.cajero.trim() === cajeroSel));
            let cumpleFechas = (Number(v.id) >= msInicio && Number(v.id) <= msFin);
            
            if(!v.anulada && v.sucursal === sucursalActual && cumpleCajero && cumpleFechas) {
                let tVentaTicket = parseFloat(v.total) || 0;
                
                let esAbono = (v.metodo || '').toLowerCase().includes('abono');
                if (!esAbono) totalVentas += tVentaTicket;

                if (v.pagos && Array.isArray(v.pagos) && v.pagos.length > 0) {
                    v.pagos.forEach(p => {
                        // Buscamos en 'montoAplicado', o sus variantes por si acaso
                        let monto = parseFloat(p.montoAplicado || p.monto || p.valor || p.importe || 0) || 0;
                        let met = (p.metodo || '').toLowerCase(); // Convertimos a minúsculas
                        
                        if (met.includes('efectivo')) { ef += monto; }
                        else if (met.includes('tarjeta')) { ta += monto; }
                        else if (met.includes('transferencia') || met.includes('transf')) { trans += monto; }
                        else if (met.includes('crédito') || met.includes('credito')) { cr += monto; }
                        else { ef += monto; } // Lo que no se reconozca, se asume efectivo por seguridad
                    });
                } else {
                    let mStr = (v.metodo || '').toLowerCase();
                    if (mStr.includes('efectivo') && mStr.includes('tarjeta')) {
                        // Venta mixta guardada como texto plano por error de versión antigua
                        ef += tVentaTicket; // Se asigna al efectivo por precaución
                    }
                    else if (mStr.includes('tarjeta')) { ta += tVentaTicket; }
                    else if (mStr.includes('transferencia') || mStr.includes('transf')) { trans += tVentaTicket; }
                    else if (mStr.includes('crédito') || mStr.includes('credito')) { cr += tVentaTicket; }
                    else { ef += tVentaTicket; } // Efectivo por defecto
                }
            }
        });

        let ing_efectivo = 0, ret_efectivo = 0;
        let listaRetirosGastos = []; 
        let listaIngresosExtra = []; 

        // 🛡️ FUSIÓN: Juntamos los movimientos de HOY con los DESCARGADOS DE LA NUBE
        let mapaMovs = {};
        (window.movimientos || []).forEach(m => { if(m && m.id) mapaMovs[m.id] = m; });
        (window.movsHistoricosTemporales || []).forEach(m => { if(m && m.id) mapaMovs[m.id] = m; });
        let todosLosMovs = Object.values(mapaMovs);

        todosLosMovs.forEach(m => {
            let cumpleCajero = (cajeroSel === "" || (m.cajero && m.cajero.trim() === cajeroSel));
            let cumpleFechas = (Number(m.id) >= msInicio && Number(m.id) <= msFin);

            if(m.sucursal === sucursalActual && cumpleCajero && cumpleFechas) {
                if (m.motivo && m.motivo.includes("RETIRO POR CORTE")) return;

                let montoM = parseFloat(m.monto) || 0;
                if(m.tipo === 'Ingreso') {
                    ing_efectivo += montoM;
                    listaIngresosExtra.push(m);
                } else if(m.tipo === 'Retiro' || m.tipo === 'Gasto') {
                    ret_efectivo += montoM;
                    listaRetirosGastos.push(m);
                }
            }
        });

        let efectivoEsperado = ef + ing_efectivo - ret_efectivo;

        currentCorteData = {
            ventasTotales: totalVentas,
            efectivoVentas: ef,
            tarjeta: ta,
            transferencia: trans,
            credito: cr,
            ingresos: ing_efectivo,
            retiros: ret_efectivo,
            esperado: efectivoEsperado,
            cajeroCorte: cajeroSel || "Todos",
            fechaInicio: inputInicio ? inputInicio.value : "",
            fechaFin: inputFin ? inputFin.value : ""
        };

        let htmlGastos = listaRetirosGastos.map(g => `<tr><td>${g.hora}</td><td>${g.motivo}</td><td style="text-align:right; color:red;">-$${parseFloat(g.monto).toFixed(2)}</td></tr>`).join('');
        if(document.getElementById('cc_lista_gastos')) document.getElementById('cc_lista_gastos').innerHTML = htmlGastos || '<tr><td colspan="3" style="text-align:center; color:#888;">No hubo retiros</td></tr>';
        if(document.getElementById('cc_detalle_gastos')) document.getElementById('cc_detalle_gastos').style.display = 'none'; 

        let htmlIngresos = listaIngresosExtra.map(g => `<tr><td>${g.hora}</td><td>${g.motivo}</td><td style="text-align:right; color:#28a745;">+$${parseFloat(g.monto).toFixed(2)}</td></tr>`).join('');
        if(document.getElementById('cc_lista_ingresos')) document.getElementById('cc_lista_ingresos').innerHTML = htmlIngresos || '<tr><td colspan="3" style="text-align:center; color:#888;">No hubo ingresos extra</td></tr>';
        if(document.getElementById('cc_detalle_ingresos')) document.getElementById('cc_detalle_ingresos').style.display = 'none'; 

        if(document.getElementById('cc_v_efectivo')) document.getElementById('cc_v_efectivo').innerText = "$" + ef.toFixed(2);
        if(document.getElementById('cc_v_ingresos')) document.getElementById('cc_v_ingresos').innerText = "+$" + ing_efectivo.toFixed(2);
        if(document.getElementById('cc_v_retiros')) document.getElementById('cc_v_retiros').innerText = "-$" + ret_efectivo.toFixed(2);
        if(document.getElementById('cc_v_esperado')) document.getElementById('cc_v_esperado').innerText = "$" + efectivoEsperado.toFixed(2);

        document.querySelectorAll('.calc-den').forEach(input => input.value = '');
        if(document.getElementById('cc_fisico')) document.getElementById('cc_fisico').value = '';
        if(document.getElementById('cc_resultado_cuadre')) {
            document.getElementById('cc_resultado_cuadre').innerText = '';
            document.getElementById('cc_resultado_cuadre').style.background = 'transparent';
        }

    } catch (e) { console.error("Error calculando:", e); }
};
// Función para mostrar/ocultar los detalles de los gastos en el corte
window.toggleDetalleGastos = function() {
    let div = document.getElementById('cc_detalle_gastos');
    if (div) {
        div.style.display = div.style.display === 'none' ? 'block' : 'none';
    }
};
// Función para mostrar/ocultar los detalles de los INGRESOS en el corte
window.toggleDetalleIngresos = function() {
    let div = document.getElementById('cc_detalle_ingresos');
    if (div) {
        div.style.display = div.style.display === 'none' ? 'block' : 'none';
    }
};

// 4. FUNCIÓN: guardarCorteCaja (Limpia de variables viejas)
window.guardarCorteCaja = function() {
    let inputFisico = document.getElementById('cc_fisico').value;
    if (inputFisico === '') return alert("❌ Debes ingresar cuánto efectivo hay en caja.");
    
    let fisico = parseFloat(inputFisico) || 0;
    let esperado = currentCorteData.esperado;
    let diferencia = fisico - esperado;

    let nombreCorte = currentCorteData.cajeroCorte === "Todos" ? "General (Z)" : "Cajero (X)";

    if (!confirm(`¿Confirmas el Corte de Caja?\n\nEfectivo Esperado: $${esperado.toFixed(2)}\nEfectivo Real: $${fisico.toFixed(2)}\nDiferencia: $${diferencia.toFixed(2)}\n\n(Se imprimirá el ticket comprobante)`)) return;

    let lblTitulo = document.getElementById('tk_corte_titulo');
    if (lblTitulo) lblTitulo.innerText = `CORTE DE CAJA`;
    
    document.getElementById('tk_corte_fecha').innerText = getFechaLocal() + " " + new Date().toLocaleTimeString();
    
    let nombreCajeroImprimir = currentCorteData.cajeroCorte === "Todos" ? "Todas las cajas" : currentCorteData.cajeroCorte;
    document.getElementById('tk_corte_cajero').innerText = nombreCajeroImprimir;
    
    document.getElementById('tk_corte_vef').innerText = "$" + currentCorteData.efectivoVentas.toFixed(2);
    document.getElementById('tk_corte_vtar').innerText = "$" + currentCorteData.tarjeta.toFixed(2);
    document.getElementById('tk_corte_vtra').innerText = "$" + currentCorteData.transferencia.toFixed(2);
    document.getElementById('tk_corte_vcre').innerText = "$" + currentCorteData.credito.toFixed(2);
    document.getElementById('tk_corte_vtot').innerText = "$" + currentCorteData.ventasTotales.toFixed(2);

    document.getElementById('tk_corte_ing').innerText = "$" + currentCorteData.ingresos.toFixed(2);
    document.getElementById('tk_corte_ret').innerText = "$" + currentCorteData.retiros.toFixed(2);

    document.getElementById('tk_corte_esp').innerText = "$" + esperado.toFixed(2);
    document.getElementById('tk_corte_fis').innerText = "$" + fisico.toFixed(2);

    let divDif = document.getElementById('tk_corte_dif_caja');
    if (diferencia === 0) {
        divDif.innerHTML = `<span>DIFERENCIA:</span> <b>✅ CUADRE PERFECTO</b>`;
    } else if (diferencia > 0) {
        divDif.innerHTML = `<span>DIFERENCIA:</span> <b style="color:black;">SOBRANTE +$${diferencia.toFixed(2)}</b>`;
    } else {
        divDif.innerHTML = `<span>DIFERENCIA:</span> <b style="color:black;">FALTANTE -$${Math.abs(diferencia).toFixed(2)}</b>`;
    }

    let idCorte = Date.now();
    let objetoCorte = {
        id: idCorte, 
        doc_id: String(idCorte), 
        fecha: getFechaLocal(), 
        hora: new Date().toLocaleTimeString(), 
        cajero: currentCorteData.cajeroCorte,
        tipo: nombreCorte, 
        sucursal: sucursalActual, 
        ventas_totales: currentCorteData.ventasTotales,
        efectivo_ventas: currentCorteData.efectivoVentas, 
        ingresos: currentCorteData.ingresos,
        gastos: currentCorteData.retiros, 
        efectivo_esperado: esperado, 
        efectivo_real: fisico, 
        diferencia: diferencia
    };
    
    if (typeof historialCortesZ === 'undefined') window.historialCortesZ = [];
    historialCortesZ.push(objetoCorte);
    
    // ❌ ADIÓS LOCALSTORAGE (Ya no saturamos la memoria de Chrome)
    // localStorage.setItem("pos_cortes_z_v1", JSON.stringify(historialCortesZ));

    // ✅ HOLA INDEXEDDB (Se guarda en el disco duro infinito)
    if (window.dbLocal) {
        dbLocal.cortes.put(objetoCorte)
            .then(() => console.log("💾 Corte guardado localmente en disco duro (IndexedDB)."))
            .catch(err => console.error("Error al guardar en disco duro:", err));
    }

    // ☁️ EL PRESENTE EN LA NUBE (Intacto)
    if (typeof db !== 'undefined') {
        db.collection("cortes_z").doc(String(idCorte)).set(objetoCorte)
        .then(() => console.log("☁️ Totales del Corte guardados exitosamente en la nube."))
        .catch(e => console.warn("Error al subir el corte a la nube:", e));
    }

    cerrarModales();
    procesarRetiroCaja(fisico, `RETIRO POR CORTE CAJA (Fondo a caja fuerte)`);
    
    setTimeout(() => { imprimirTicket('ticket_corte_print_area'); }, 500);
};

window.sumarDenominaciones = function() {
    let totalFisico = 0;
    document.querySelectorAll('.calc-den').forEach(input => {
        let valorBillete = parseFloat(input.getAttribute('data-val'));
        let cantidad = parseFloat(input.value) || 0;
        totalFisico += (valorBillete * cantidad);
    });
    
    let fisicoInput = document.getElementById('cc_fisico');
    fisicoInput.value = totalFisico > 0 ? totalFisico.toFixed(2) : '';
    window.calcularDiferenciaCorte();
};

window.calcularDiferenciaCorte = function() {
    let fisico = parseFloat(document.getElementById('cc_fisico').value) || 0;
    let esperado = currentCorteData.esperado;
    let diferencia = fisico - esperado;
    
    let divResultado = document.getElementById('cc_resultado_cuadre');

    if (diferencia === 0) {
        divResultado.innerText = "✅ CAJA CUADRADA EXACTA ($0.00)";
        divResultado.style.background = "#d4edda";
        divResultado.style.color = "#155724";
    } else if (diferencia > 0) {
        divResultado.innerText = `⚠️ SOBRANTE DE CAJA: +$${diferencia.toFixed(2)}`;
        divResultado.style.background = "#fff3cd";
        divResultado.style.color = "#856404";
    } else {
        divResultado.innerText = `🚨 FALTANTE DE CAJA: -$${Math.abs(diferencia).toFixed(2)}`;
        divResultado.style.background = "#f8d7da";
        divResultado.style.color = "#721c24";
    }
};


// ====================================================================
// === 🧮 CÁLCULO DE COSTO PROMEDIO AUTOMÁTICO (PEPS/PROMEDIO) ========
// ====================================================================
window.aplicarCostoPromedio = function(cod, cantidadEntrante, costoCompraNuevo) {
    let item = inv[cod];
    if (!item) return;

    // 1. Obtenemos cuánto tenemos y a qué costo
    let stockActual = parseFloat(item.stock[sucursalActual]) || 0;
    if (stockActual < 0) stockActual = 0; // Si había negativos por errores, partimos de cero para no arruinar la matemática

    let costoActual = parseFloat(item.cos) || 0;
    let cantNueva = parseFloat(cantidadEntrante) || 0;
    let costoNuevo = parseFloat(costoCompraNuevo) || 0;

    // 2. Aplicamos la fórmula financiera de Costo Promedio
    let valorInventarioViejo = stockActual * costoActual;
    let valorInventarioNuevo = cantNueva * costoNuevo;
    let piezasTotales = stockActual + cantNueva;

    if (piezasTotales > 0) {
        let costoPromedio = (valorInventarioViejo + valorInventarioNuevo) / piezasTotales;
        
        // 3. Actualizamos el catálogo con el nuevo costo redondeado a 2 decimales
        item.cos = costoPromedio.toFixed(2);
        
        // 4. Lo mandamos a la Nube (PocketBase) para que todas las sucursales tengan el nuevo costo
        if(typeof db !== 'undefined') {
            db.collection("inventario").doc(cod).set(item).catch(e => console.warn("Error al subir costo promedio a la nube:", e));
        }
        
        console.log(`📦 Costo Promedio de [${item.nom}] actualizado a $${item.cos}`);
    }
};
// ==========================================
// 💳 INTEGRACIÓN MERCADO PAGO (POINT SMART)
// ==========================================

// 1. Cargar las credenciales al abrir la página
async function cargarConfigMP() {
    try {
        // Buscamos si ya hay una configuración guardada para esta sucursal
        const records = await pb.collection('config_mp').getFullList({
            filter: `sucursal = "${sucursalActual}"`
        });

        if (records.length > 0) {
            let config = records[0];
            document.getElementById('mp_activo').checked = config.activo;
            document.getElementById('mp_token').value = config.access_token || "";
            document.getElementById('mp_device').value = config.device_id || "";
            
            // Guardamos esto en la memoria local para usarlo rápido al cobrar
            localStorage.setItem("mp_config_" + sucursalActual, JSON.stringify(config));
        }
    } catch (err) {
        console.log("Aún no hay configuración de MP para esta sucursal o falta la tabla.");
    }
}

// 2. Guardar las credenciales en la nube
async function guardarConfigMP() {
    let activo = document.getElementById('mp_activo').checked;
    let token = document.getElementById('mp_token').value.trim();
    let device = document.getElementById('mp_device').value.trim();

    if (activo && (!token || !device)) {
        alert("⚠️ Si activas la conexión, debes llenar el Token y el Device ID.");
        return;
    }

    let data = {
        sucursal: sucursalActual,
        activo: activo,
        access_token: token,
        device_id: device
    };

    try {
        // Revisamos si actualizamos o creamos uno nuevo
        const records = await pb.collection('config_mp').getFullList({
            filter: `sucursal = "${sucursalActual}"`
        });

        if (records.length > 0) {
            await pb.collection('config_mp').update(records[0].id, data);
        } else {
            await pb.collection('config_mp').create(data);
        }
        
        localStorage.setItem("mp_config_" + sucursalActual, JSON.stringify(data));
        alert("✅ Configuración de Mercado Pago guardada correctamente.");
        
    } catch (err) {
        console.error(err);
        alert("❌ Error al guardar. Verifica que creaste la tabla 'config_mp' en PocketBase.");
    }
}

// Llama a esta función dentro de tu función inicial (la que arranca el sistema)
// cargarConfigMP();
// ==========================================
// 🚀 ORDEN DE COBRO A TERMINAL FÍSICA
// ==========================================
async function enviarCobroTerminal(montoCobro, idTicketTemporal) {
    const elTotal = document.getElementById('m_total');
    let lblTotalOriginal = elTotal.innerText; 

    elTotal.style.fontSize = "16px"; 
    elTotal.style.fontWeight = "normal";
    elTotal.style.color = "#009ee3"; 
    elTotal.innerHTML = `<div class="loader-mp"></div><span style="font-size: 13px !important; font-weight: 500;">CONECTANDO TERMINAL...</span>`;

    try {
        // Hacemos la petición a NUESTRO PROPIO SERVIDOR de PocketBase
        // Reemplaza la URL si tu dominio es diferente
        const respuesta = await fetch("https://onyx-badger.pikapod.net/api/cobrar-mp", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
                monto: montoCobro,
                sucursal: sucursalActual, // Le decimos qué sucursal es para que el servidor busque la terminal correcta
                ticketId: idTicketTemporal || Math.floor(Math.random() * 10000)
            })
        });

        const resultado = await respuesta.json();

        if (respuesta.ok && !resultado.error) {
            elTotal.innerText = "💳 PASE TARJETA";
            alert("✅ Orden enviada. Pídele al cliente que pase o inserte su tarjeta en la terminal.");
            return resultado.id; // Retornamos el ID para luego rastrear si se aprobó
        } else {
            console.error("Error devuelto por nuestro servidor:", resultado);
            elTotal.innerText = lblTotalOriginal;
            elTotal.style.color = "var(--s)";
            alert("❌ Error en la terminal: " + (resultado.error || "Revisa si está encendida."));
            return false;
        }
    } catch (error) {
        console.error("Fallo de red:", error);
        elTotal.innerText = lblTotalOriginal;
        elTotal.style.color = "var(--s)";
        alert("⚠️ Ocurrió un problema de conexión con el servidor.");
        return false;
    }
}
async function rastrearPagoTerminal(paymentIntentId, sucursal) {
    // Apuntamos directamente a nuestro nuevo túnel seguro en PocketBase
    const url = `https://onyx-badger.pikapod.net/api/estado-mp/${sucursal}/${paymentIntentId}`;

    return new Promise((resolve) => {
        // Creamos un ciclo que pregunta cada 3 segundos
        const intervalo = setInterval(async () => {
            try {
                let res = await fetch(url);
                let estado = await res.json();

                if (estado.state === "FINISHED") {
                    clearInterval(intervalo); // Detenemos el reloj
                    alert("✅ ¡Pago Aprobado!");
                    resolve(true);
                } else if (estado.state === "CANCELED" || estado.state === "ERROR") {
                    clearInterval(intervalo);
                    alert("❌ Pago cancelado o rechazado por el banco.");
                    resolve(false);
                }
                // Si el estado es "OPEN", simplemente vuelve a preguntar en 3 seg.
            } catch (error) {
                console.error("Error al rastrear:", error);
            }
        }, 3000); 
    });
}
// ==========================================
// 💳 INTEGRACIÓN GETNET (SANTANDER)
// ==========================================

// Cambiar visualmente los campos según lo que elija el usuario
window.toggleGetnetCampos = function() {
    let tipo = document.getElementById('gn_tipo').value;
    if (tipo === 'local') {
        document.getElementById('gn_campos_local').style.display = 'block';
        document.getElementById('gn_campos_nube').style.display = 'none';
    } else {
        document.getElementById('gn_campos_local').style.display = 'none';
        document.getElementById('gn_campos_nube').style.display = 'block';
    }
};

// Cargar la configuración de Getnet al abrir
async function cargarConfigGetnet() {
    try {
        const records = await pb.collection('config_getnet').getFullList({
            filter: `sucursal = "${sucursalActual}"`
        });

        if (records.length > 0) {
            let config = records[0];
            document.getElementById('gn_activo').checked = config.activo;
            document.getElementById('gn_tipo').value = config.tipo_conexion || "local";
            document.getElementById('gn_ip').value = config.ip_local || "";
            document.getElementById('gn_token').value = config.token_nube || "";
            document.getElementById('gn_device').value = config.device_id || "";
            
            toggleGetnetCampos(); // Ajustamos la vista
            localStorage.setItem("gn_config_" + sucursalActual, JSON.stringify(config));
        }
    } catch (err) {
        console.log("Aún no hay configuración de Getnet para esta sucursal.");
    }
}

// Guardar la configuración de Getnet
async function guardarConfigGetnet() {
    let activo = document.getElementById('gn_activo').checked;
    let tipo = document.getElementById('gn_tipo').value;
    let ip = document.getElementById('gn_ip').value.trim();
    let token = document.getElementById('gn_token').value.trim();
    let device = document.getElementById('gn_device').value.trim();

    if (activo) {
        if (tipo === 'local' && !ip) return alert("⚠️ Ingresa la Dirección IP de la terminal.");
        if (tipo === 'nube' && (!token || !device)) return alert("⚠️ Faltan datos de la conexión en la nube.");
    }

    let data = {
        sucursal: sucursalActual,
        activo: activo,
        tipo_conexion: tipo,
        ip_local: ip,
        token_nube: token,
        device_id: device
    };

    try {
        const records = await pb.collection('config_getnet').getFullList({
            filter: `sucursal = "${sucursalActual}"`
        });

        if (records.length > 0) {
            await pb.collection('config_getnet').update(records[0].id, data);
        } else {
            await pb.collection('config_getnet').create(data);
        }
        
        localStorage.setItem("gn_config_" + sucursalActual, JSON.stringify(data));
        alert("✅ Configuración de Getnet guardada correctamente.");
        
    } catch (err) {
        console.error(err);
        alert("❌ Error al guardar. Verifica que creaste la tabla 'config_getnet' en PocketBase.");
    }
}

// Llama a esta función dentro de tu función que arranca el sistema para que se carguen al iniciar
// cargarConfigGetnet();
// ==========================================
// 🚀 ORDEN DE COBRO A TERMINAL GETNET
// ==========================================

async function enviarCobroGetnet(montoCobro) {
    let configGN = JSON.parse(localStorage.getItem("gn_config_" + sucursalActual) || "{}");
    
    if (!configGN.activo) return false;

    // Efecto visual Santander
    let lblTotalOriginal = document.getElementById('m_total').innerText;
    document.getElementById('m_total').innerText = "⏳ GETNET...";
    document.getElementById('m_total').style.color = "#ec0000"; // Rojo Santander

    try {
        let url = "";
        let opciones = {};

        if (configGN.tipo_conexion === "local") {
            // 📡 CONEXIÓN RED LOCAL (Wi-Fi Directo a la IP)
            url = `http://${configGN.ip_local}/api/v1/payment`; // <- URL sujeta al manual
            opciones = {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ amount: parseFloat(montoCobro) })
            };
        } else {
            // ☁️ CONEXIÓN EN LA NUBE (Clover / Smart)
            url = `https://api.getnet.com/v1/devices/${configGN.device_id}/payment`; // <- URL sujeta al manual
            opciones = {
                method: "POST",
                headers: {
                    "Authorization": `Bearer ${configGN.token_nube}`,
                    "Content-Type": "application/json"
                },
                body: JSON.stringify({ amount: parseFloat(montoCobro) })
            };
        }

        /* ⚠️ NOTA: Este fetch está comentado hasta tener el manual exacto de la terminal.
        Cuando lo tengas, solo quitamos las diagonales "//" de las dos líneas de abajo.
        
        const respuesta = await fetch(url, opciones);
        if (respuesta.ok) return true; 
        */

        // Simulador de fallo para obligar al cajero a confirmar manual mientras no tengamos el manual
        throw new Error("API de Getnet en espera de configuración manual.");

    } catch (error) {
        console.error("Fallo Getnet:", error);
        document.getElementById('m_total').innerText = lblTotalOriginal;
        document.getElementById('m_total').style.color = "var(--s)";
        return false;
    }
}
// ====================================================================
// 🔍 FUNCIÓN MAESTRA CONECTORA PARA EL BUSCADO GLOBAL
// ====================================================================
// ====================================================================
// 🔍 FUNCIÓN MAESTRA CONECTORA PARA EL BUSCADO GLOBAL
// ====================================================================
window.seleccionarBusqueda = function(cod) {
    try {
        // 1. Cerramos el modal de búsqueda inmediatamente
        let modalBuscar = document.getElementById('modalBuscar');
        if (modalBuscar) modalBuscar.style.display = 'none';

        // 🔍 DETECCIÓN DIRECTA EN PANTALLA:
        let panelCompras = document.getElementById('compras') || document.getElementById('c-tab');
        let estoyEnPestañaCompras = panelCompras && panelCompras.style.display !== 'none' && panelCompras.style.visibility !== 'hidden';

        let panelKits = document.getElementById('k-tab');
        let estoyEnPestañaKits = panelKits && panelKits.style.display !== 'none';

        let panelPromos = document.getElementById('pro-tab');
        let estoyEnPestañaPromos = panelPromos && panelPromos.style.display !== 'none';

        if (estoyEnPestañaCompras) {
            // 📥 INYECCIÓN EN COMPRAS
            let inputC = document.getElementById('c_cod');
            if (inputC) {
                inputC.value = cod;
                setTimeout(() => { if (typeof handleCompraScan === 'function') handleCompraScan({ key: 'Enter' }); }, 50);
            }
        } 
        else if (estoyEnPestañaKits) {
            // 📦 INYECCIÓN EN KITS (Componentes)
            let inputK = document.getElementById('k_comp_cod');
            if (inputK) {
                inputK.value = cod;
                // Si quieres que al seleccionar se agregue de inmediato o haga algo, puedes poner una función aquí. 
                // Por ahora solo llenará la cajita.
                inputK.focus();
            }
        }
        else if (estoyEnPestañaPromos) {
            // 🏷️ INYECCIÓN EN PROMOCIONES
            let inputP = document.getElementById('pr_cod');
            if (inputP) {
                inputP.value = cod;
                setTimeout(() => { if (typeof verificarProdPromo === 'function') verificarProdPromo(); }, 50);
            }
        }
        else {
            // 🛒 SI NO ESTÁ EN NINGUNA DE LAS ANTERIORES, PROCEDE CON VENTAS
            cerrarModales();
            
            let panelVentas = document.getElementById('ventas');
            let estoyEnVentas = panelVentas && panelVentas.style.display !== 'none';

            if (estoyEnVentas || tabActual === 'v-tab') {
                let inputV = document.getElementById('v_cod');
                if (inputV) inputV.value = cod;
                setTimeout(() => {
                    if (typeof handleVenta === 'function') handleVenta({ key: 'Enter' });
                }, 50);
            } 
        }
    } catch (e) {
        console.error("❌ Error en seleccionarBusqueda:", e);
    }
};
// ====================================================================
// === 💸 NAVEGACIÓN RÁPIDA POR TECLADO PARA LA CALCULADORA ========
// ====================================================================

// 1. Interceptamos las teclas cuando el cajero escribe en la calculadora
document.addEventListener('keydown', function(e) {
    // Verificamos si estamos escribiendo dentro de un cuadrito de denominación (.calc-den)
    if (e.target && e.target.classList.contains('calc-den')) {
        let inputs = Array.from(document.querySelectorAll('.calc-den'));
        let index = inputs.indexOf(e.target);

        // Si presiona ENTER, Flecha Abajo o Flecha Derecha (Avanzar)
        if (e.key === 'Enter' || e.key === 'ArrowDown' || e.key === 'ArrowRight') {
            e.preventDefault(); // Evitamos que la pantalla brinque
            
            if (index < inputs.length - 1) {
                // Brinca al siguiente billete/moneda y selecciona el texto
                inputs[index + 1].focus();
                inputs[index + 1].select();
            } else {
                // Si ya está en la última moneda ($0.50) y da Enter, salta al campo manual de EFECTIVO FÍSICO
                let campoFisico = document.getElementById('cc_fisico');
                if (campoFisico) { 
                    campoFisico.focus(); 
                    campoFisico.select(); 
                }
            }
        }
        // Si presiona Flecha Arriba o Flecha Izquierda (Retroceder)
        else if (e.key === 'ArrowUp' || e.key === 'ArrowLeft') {
            e.preventDefault();
            if (index > 0) {
                // Regresa al billete anterior y selecciona el texto
                inputs[index - 1].focus();
                inputs[index - 1].select();
            }
        }
    }
});


// ====================================================================
// === ⚓ SEGURO ANTI-SALTOS Y REPARACIÓN DEL MENÚ SUPERIOR ============
// ====================================================================

// 1. Sobreescribimos la función rebelde para que no jale la pantalla hacia abajo
function cerrarModales() { 
    document.querySelectorAll('.modal').forEach(m => m.style.display = 'none'); 
    setTimeout(() => { 
        // El secreto está en el "preventScroll: true"
        if(tabActual === 'v-tab') {
            let inputV = document.getElementById('v_cod');
            if(inputV) inputV.focus({ preventScroll: true }); 
        }
        if(tabActual === 'c-tab') {
            let inputC = document.getElementById('c_cod');
            if(inputC) inputC.focus({ preventScroll: true }); 
        }
        if(tabActual === 'i-tab') {
            let inputI = document.querySelector('input[placeholder*="Buscar por código o nombre"]');
            if(inputI) {
                inputI.focus({ preventScroll: true });
                if(inputI.value) inputI.select();
            }
        }
    }, 150); 
}

// 2. Obligamos a la pantalla a quedarse en la coordenada 0 (hasta arriba) al recargar
window.addEventListener('load', () => {
    setTimeout(() => window.scrollTo(0, 0), 50);
    setTimeout(() => window.scrollTo(0, 0), 150);
    setTimeout(() => window.scrollTo(0, 0), 300);
});
// Variable global para recordar qué compra vamos a anular
let idCompraTemporal = null;

// 1. Esta función solo abre la ventanita con los asteriscos
function anularCompraAdmin(idCompra) {
    idCompraTemporal = idCompra; // Guardamos el ID
    document.getElementById("input_password_anular").value = ""; // Limpiamos la caja de texto
    document.getElementById("modalPasswordAnular").style.display = "flex"; // Mostramos la ventana
}

// 2. Esta función se dispara cuando tecleas la clave y le das a "ANULAR"
// 2. Esta función se dispara cuando tecleas la clave y le das a "ANULAR"
async function ejecutarAnulacionCompra() {
    let passwordIngresada = document.getElementById("input_password_anular").value;
    if (passwordIngresada === "") return alert("⚠️ Por favor ingresa una contraseña.");

    if (!usuariosData["Admin"] || usuariosData["Admin"].pin !== passwordIngresada) {
        return alert("❌ Contraseña incorrecta. Operación cancelada.");
    }
    document.getElementById("modalPasswordAnular").style.display = "none";

    try {
        let cIndex = compras.findIndex(c => c.id == idCompraTemporal || c.doc_id == idCompraTemporal);
        if (cIndex === -1) return alert("❌ No se encontró la compra en el sistema.");

        let compraReal = compras[cIndex];
        if (compraReal.anulada) return alert("⚠️ Esta compra ya estaba anulada.");

        // 🌟 Sucursal real de la compra
        let sucursalOrigen = String(compraReal.sucursal || sucursalActual || "").replace(/📍/g, '').trim();

        // 🌟 1. AJUSTE FINANCIERO DEL PROVEEDOR BLINDADO (Local y Nube ⚡)
        let nomProv = String(compraReal.proveedor || compraReal.prov || "").trim();
        let esCredito = compraReal.es_credito || (compraReal.metodo && String(compraReal.metodo).toLowerCase().includes('cr')) || (parseFloat(compraReal.monto_credito) > 0);

        if (nomProv && esCredito && typeof proveedores !== 'undefined') {
            let nomLimpio = nomProv.split('_')[0].trim();
            let idUnico = nomLimpio + "_" + sucursalOrigen;

            // 🎯 Detectar la clave exacta (ej: 'prueba_San Martin' o 'prueba')
            let claveProv = proveedores[idUnico] ? idUnico : (proveedores[nomProv] ? nomProv : null);
            if (!claveProv) {
                claveProv = Object.keys(proveedores).find(k => k.toLowerCase() === idUnico.toLowerCase() || k.toLowerCase().startsWith(nomLimpio.toLowerCase()));
            }

            if (claveProv && proveedores[claveProv]) {
                let dineroARestar = parseFloat(compraReal.monto_credito) || parseFloat(compraReal.total) || 0;
                let saldoActual = parseFloat(proveedores[claveProv].saldo) || 0;
                let nuevoSaldo = parseFloat((Math.max(0, saldoActual - dineroARestar)).toFixed(2));
                
                // Actualizamos en memoria local
                proveedores[claveProv].saldo = nuevoSaldo;

                if (!Array.isArray(proveedores[claveProv].historial)) proveedores[claveProv].historial = [];
                proveedores[claveProv].historial.push({
                    fecha: typeof getFechaLocal === 'function' ? getFechaLocal() : new Date().toISOString().split('T')[0],
                    hora: new Date().toLocaleTimeString(),
                    tipo: 'Anulación de Compra',
                    monto: -dineroARestar,
                    detalle: `Cancelación Compra Folio: ${compraReal.id || compraReal.doc_id}`
                });

                try { localStorage.setItem("pos_proveedores_v1", JSON.stringify(proveedores)); } catch(e){}
                
                // ☁️ 🚀 Sincronización limpia con PocketBase / Firebase
                if (typeof pb !== 'undefined') {
                    (async () => {
                        try {
                            let provNube = await pb.collection('proveedores').getFirstListItem(`doc_id='${claveProv}'`, { requestKey: null });
                            if (provNube && provNube.data) {
                                provNube.data.saldo = nuevoSaldo;
                                provNube.data.historial = proveedores[claveProv].historial;
                                await pb.collection('proveedores').update(provNube.id, { data: provNube.data }, { requestKey: null });
                            }
                        } catch(e) { console.warn("Error proveedor PB anulación", e); }
                    })();
                } else if (typeof db !== 'undefined') {
                    db.collection("proveedores").doc(claveProv).set({
                        saldo: firebase.firestore.FieldValue.increment(-dineroARestar)
                    }, { merge: true }).catch(e => console.error("Error financiero en la nube:", e));
                }
            }
        }

        // 📦 2. DEVOLUCIÓN DE STOCK Y KARDEX BLINDADA
        let listaArticulos = compraReal.items || compraReal.detalles || [];
        listaArticulos.forEach(item => {
            try {
                let pOriginal = inv[item.cod] || {};
                let codMaestro = (pOriginal.grupo && inv[pOriginal.grupo]) ? pOriginal.grupo : item.cod;
                let pMaestro = inv[codMaestro] || pOriginal;

                if (pMaestro && pMaestro.nom) {
                    if (typeof pMaestro.stock !== 'object' || pMaestro.stock === null) {
                        let stockNumerico = parseFloat(pMaestro.stock) || parseFloat(pMaestro.existencia) || parseFloat(pMaestro.can) || 0;
                        pMaestro.stock = {};
                        pMaestro.stock[sucursalOrigen] = stockNumerico;
                    }

                    let stockAntesReal = parseFloat(pMaestro.stock[sucursalOrigen]) || 0;
                    let cantDevuelta = parseFloat(item.can);
                    let stockDespuesReal = parseFloat((stockAntesReal - cantDevuelta).toFixed(3));
                    
                    pMaestro.stock[sucursalOrigen] = stockDespuesReal;
                    
                    if (typeof pb !== 'undefined' && codMaestro) { 
                        (async () => {
                            try {
                                let pNube = await pb.collection('inventario').getFirstListItem(`doc_id='${codMaestro}'`, { requestKey: null });
                                if (pNube && pNube.data) {
                                    if (!pNube.data.stock) pNube.data.stock = {};
                                    pNube.data.stock[sucursalOrigen] = (parseFloat(pNube.data.stock[sucursalOrigen]) || 0) - cantDevuelta;
                                    pNube.data.updatedAt = Date.now();
                                    await pb.collection('inventario').update(pNube.id, { data: pNube.data }, { requestKey: null });
                                }
                            } catch(e) { console.warn("Error PB stock anulación:", e); }
                        })();
                    } else if (typeof db !== 'undefined' && codMaestro) { 
                        (async () => {
                            try {
                                let docSnap = await db.collection("inventario").doc(String(codMaestro)).get();
                                if (docSnap.exists) {
                                    let pNube = docSnap.data();
                                    if (!pNube.stock) pNube.stock = {};
                                    if (!pNube.inv_sucursales) pNube.inv_sucursales = {};
                                    
                                    if (pNube.stock[sucursalOrigen] !== undefined) pNube.stock[sucursalOrigen] = (parseFloat(pNube.stock[sucursalOrigen]) || 0) - cantDevuelta;
                                    else pNube.inv_sucursales[sucursalOrigen] = (parseFloat(pNube.inv_sucursales[sucursalOrigen]) || 0) - cantDevuelta;
                                    
                                    await db.collection("inventario").doc(String(codMaestro)).set(pNube);
                                }
                            } catch(e) { console.warn("Error FB stock anulación.", e); }
                        })();
                    }
                    
                    if (typeof registrarEnKardex === 'function') {
                        let nomAnotar = item.nom || pOriginal.nom || pMaestro.nom || "Artículo Desconocido";
                        registrarEnKardex(codMaestro, nomAnotar, "ANULACIÓN COMPRA", -cantDevuelta, 0, item.cos, stockAntesReal, stockDespuesReal, sucursalOrigen);
                    }
                }
            } catch (errItem) {
                console.error(`⚠️ Error al devolver item ${item.cod}:`, errItem);
            }
        });
        
        try { localStorage.setItem("pos_precision_v6", JSON.stringify(inv)); } catch(e){}

        // 🏷️ 3. SELLAMOS LA COMPRA COMO ANULADA
        compraReal.anulada = true;
        try { 
            localStorage.setItem("pos_compras_local", JSON.stringify(compras)); 
        } catch(e) { 
            console.warn("Memoria local de compras llena."); 
        }
        
        // Sincronización de compra anulada a la nube
        if (typeof pb !== 'undefined') {
            (async () => {
                try {
                    let compNube = await pb.collection("compras").getFirstListItem(`doc_id='${compraReal.id}'`, { requestKey: null });
                    if (compNube && compNube.data) {
                        compNube.data.anulada = true;
                        await pb.collection("compras").update(compNube.id, { data: compNube.data }, { requestKey: null });
                    }
                } catch(e) { console.warn("Error marcando compra anulada en PB", e); }
            })();
        } else if (typeof db !== 'undefined') {
            db.collection("compras").doc(String(compraReal.id)).set({ anulada: true }, { merge: true });
        }

        if (typeof visorComprasIndices !== 'undefined' && typeof currentVisorCompraPos !== 'undefined' && visorComprasIndices[currentVisorCompraPos]) {
            visorComprasIndices[currentVisorCompraPos].anulada = true;
        }

        // Devolución de efectivo al cajón si aplica
        if (compraReal.metodo && String(compraReal.metodo).toLowerCase().includes("efectivo")) {
            if (typeof window.actualizarAcumuladorSesion === 'function') {
                window.actualizarAcumuladorSesion('compra_efectivo', -parseFloat(compraReal.total || 0));
            }
        }

        alert("✅ Compra anulada. Se restó el stock y el saldo del proveedor en su sucursal correspondiente.");
        
        // 🔄 4. REFRESCAMOS PANTALLAS
        if (typeof renderVisorCompraActiva === 'function') renderVisorCompraActiva(); 
        if (typeof renderI === 'function') renderI();
        if (typeof renderProveedores === 'function') renderProveedores();
        if (typeof tabActual !== 'undefined' && tabActual === 'r-tab' && typeof renderCorte === 'function') renderCorte();

    } catch (error) {
        console.error("Error al anular compra:", error);
        alert("❌ Ocurrió un error al intentar anular.");
    }
}
// ======================================================================
// ⚙️ MOTOR DE PAGOS MIXTOS Y SALDOS EN VIVO (ACTUALIZADO)
// ======================================================================

// 1. EL CALCULADOR DE SALDOS (La versión "Todo-Terreno" que no habías puesto)
function calcularCajaFisicaReal(nombreCajero) {
    let saldo = 0;
    let hoy = typeof getFechaLocal === 'function' ? getFechaLocal() : new Date().toLocaleString("sv-SE", { timeZone: "America/Mexico_City" }).substring(0, 10);
    let hoyLimpio = String(hoy).trim();
    let cajeroBuscado = String(nombreCajero).trim().toLowerCase();

    if (typeof ventas !== 'undefined') {
        ventas.forEach(v => {
            if (v.anulada === true) return;
            let fVenta = String(v.fecha || "").trim();
            let cVenta = String(v.cajero || "").trim().toLowerCase();

            if (fVenta.includes(hoyLimpio) && cVenta.includes(cajeroBuscado)) {
                if (v.pagos && Array.isArray(v.pagos)) {
                    v.pagos.forEach(p => {
                        let metodo = String(p.metodo || "").toLowerCase();
                        if (metodo.includes("efectivo")) saldo += parseFloat(p.montoAplicado || p.montoEntregado || 0);
                    });
                } else {
                    let metodo = String(v.metodo || "").toLowerCase();
                    if (metodo.includes("efectivo") || metodo.includes("mixto")) saldo += parseFloat(v.efectivo || v.total || v.monto || 0);
                }
            }
        });
    }

    if (typeof movimientos !== 'undefined') {
        movimientos.forEach(m => {
            let fMov = String(m.fecha || "").trim();
            let cMov = String(m.cajero || "").trim().toLowerCase();

            if (fMov.includes(hoyLimpio) && cMov.includes(cajeroBuscado)) {
                let tipoMov = String(m.tipo || "").toLowerCase();
                let montoMov = parseFloat(m.monto || m.total || 0);
                if (tipoMov.includes("ingreso") || tipoMov.includes("entrada")) saldo += montoMov;
                if (tipoMov.includes("retiro") || tipoMov.includes("gasto") || tipoMov.includes("compra")) saldo -= montoMov;
            }
        });
    }
    return saldo;
}


// ======================================================================
// 🎛️ CONTROLADORES DEL PAGO MIXTO MULTI-CAJAS
// ======================================================================

// 1. LLENAMOS LOS DOS MENÚS DESPLEGABLES CON LOS SALDOS REALES
function cargarCajerosEnModal() {
    let select1 = document.getElementById("origen_efectivo_1");
    let select2 = document.getElementById("origen_efectivo_2");
    if (!select1 || !select2) return;

    let miNombre = typeof usuarioActual !== 'undefined' ? usuarioActual : 'Caja_Actual';
    let opcionesHTML = `<option value="${miNombre}">Mi Caja Actual ($${calcularCajaFisicaReal(miNombre).toFixed(2)})</option>`;

    let cajerosActivos = new Set(["Admin", "Martin"]);
    if (typeof ventas !== 'undefined') ventas.forEach(v => { if (v.cajero) cajerosActivos.add(v.cajero); });
    if (typeof movimientos !== 'undefined') movimientos.forEach(m => { if (m.cajero) cajerosActivos.add(m.cajero); });

    cajerosActivos.forEach(cajero => {
        if (cajero !== miNombre && cajero !== "Caja_Actual") {
            let saldoCajero = calcularCajaFisicaReal(cajero);
            let alerta = saldoCajero < 0 ? " ⚠️" : "";
            opcionesHTML += `<option value="${cajero}">Caja - ${cajero} ($${saldoCajero.toFixed(2)})${alerta}</option>`;
        }
    });

    select1.innerHTML = opcionesHTML;
    select2.innerHTML = `<option value="">-- No usar segunda caja --</option>` + opcionesHTML;
}

// 2. ABRIR VENTANA Y LIMPIAR CAJAS (VERSIÓN NUEVA)
function abrirPagoMixtoCompra(totalCompra) {
    totalCompraAProcesar = parseFloat(totalCompra) || 0;
    
    let modal = document.getElementById("modalPagoMixtoCompra");
    if (!modal) return; 

    document.getElementById("pago_compra_efectivo_1").value = totalCompraAProcesar.toFixed(2);
    document.getElementById("pago_compra_efectivo_2").value = "0.00";
    document.getElementById("pago_compra_tarjeta").value = "0.00";
    document.getElementById("pago_compra_credito").value = "0.00";
    document.getElementById("pago_mixto_compra_total").innerText = totalCompraAProcesar.toFixed(2);

    modal.style.display = "flex";
    calcularRestanteCompra(); 
    cargarCajerosEnModal();

    let hoyLocal = typeof getFechaLocal === 'function' ? getFechaLocal() : new Date().toLocaleString("sv-SE", { timeZone: "America/Mexico_City" }).substring(0, 10);
    pb.collection('ventas').getFullList({ requestKey: null }).then(records => {
        let vNube = records.map(r => r.data).filter(v => String(v.fecha).trim() === hoyLocal);
        let mapaTemp = {};
        if (typeof ventas !== 'undefined') ventas.forEach(v => mapaTemp[v.id] = v);
        vNube.forEach(v => mapaTemp[v.id] = v);
        ventas = Object.values(mapaTemp).sort((a,b) => a.id - b.id);
        cargarCajerosEnModal();
    }).catch(e => console.log("Sincronización de fondo falló", e));
}

// 3. MATEMÁTICAS EN VIVO
function calcularRestanteCompra() {
    let ef1 = parseFloat(document.getElementById("pago_compra_efectivo_1").value) || 0;
    let ef2 = parseFloat(document.getElementById("pago_compra_efectivo_2").value) || 0;
    let tarj = parseFloat(document.getElementById("pago_compra_tarjeta").value) || 0;
    let cred = parseFloat(document.getElementById("pago_compra_credito").value) || 0;
    
    let sumado = ef1 + ef2 + tarj + cred;
    let diferencia = totalCompraAProcesar - sumado;
    
    let alerta = document.getElementById("alerta_restante_compra");
    let btnConfirmar = document.getElementById("btn_confirmar_pago_compra");

    if (Math.abs(diferencia) < 0.01) {
        alerta.style.background = "#d4edda"; alerta.style.color = "#155724";
        alerta.innerText = "✅ ¡Todo cuadra a la perfección!";
        btnConfirmar.disabled = false;
    } else if (diferencia > 0) {
        alerta.style.background = "#fff3cd"; alerta.style.color = "#856404";
        alerta.innerText = `⚠️ Te falta cubrir: $${diferencia.toFixed(2)}`;
        btnConfirmar.disabled = true;
    } else {
        alerta.style.background = "#f8d7da"; alerta.style.color = "#721c24";
        alerta.innerText = `❌ La suma se pasa por: $${Math.abs(diferencia).toFixed(2)}`;
        btnConfirmar.disabled = true;
    }
}

// 4. EL BOTÓN CONFIRMAR FINAL
async function guardarCompraMixtaFinal() {
    let ef1 = parseFloat(document.getElementById("pago_compra_efectivo_1").value) || 0;
    let ori1 = document.getElementById("origen_efectivo_1").value;
    let ef2 = parseFloat(document.getElementById("pago_compra_efectivo_2").value) || 0;
    let ori2 = document.getElementById("origen_efectivo_2").value;
    let tarj = parseFloat(document.getElementById("pago_compra_tarjeta").value) || 0;
    let cred = parseFloat(document.getElementById("pago_compra_credito").value) || 0;

    let provInput = document.getElementById("c_proveedor");
    let proveedor = provInput ? provInput.value.trim() : "";

    if (cred > 0 && proveedor === "") {
        alert("❌ ERROR: Estás dejando una parte A CRÉDITO. Es OBLIGATORIO escribir el nombre del Proveedor en el menú principal para saber a quién le debes.");
        document.getElementById('modalPagoMixtoCompra').style.display = 'none';
        if (provInput) provInput.focus();
        return;
    }

    let distribucionCajas = {};
    if (ef1 > 0 && ori1) distribucionCajas[ori1] = (distribucionCajas[ori1] || 0) + ef1;
    if (ef2 > 0 && ori2) distribucionCajas[ori2] = (distribucionCajas[ori2] || 0) + ef2;
    if (tarj > 0) distribucionCajas["Banco_Directo"] = tarj;

    let metadatosPago = {
        metodo: "Mixto Especial",
        cajas_afectadas: distribucionCajas,
        es_credito: cred > 0,
        monto_credito: cred
    };

    document.getElementById('modalPagoMixtoCompra').style.display = 'none';
    isGuardandoCompra = true;
    
    try {
        await procesarGuardadoEInventario(totalCompraAProcesar, "Mixto", metadatosPago);
        alert("✅ Compra Mixta distribuida y guardada correctamente.");
    } catch (e) {
        console.error(e);
        alert("Hubo un error al guardar.");
    } finally {
        isGuardandoCompra = false;
    }
}
/// ======================================================================
// 🕵️ MÓDULO DE INVENTARIO CIEGO (FASE 2: ADMINISTRADOR)
// ======================================================================
// ======================================================================
// 🕵️ MÓDULO DE INVENTARIO CIEGO (FASE 2: ADMINISTRADOR + SYNC NUBE)
// ======================================================================
let sesionesPendientesGlobales = [];
let sesionEnRevisionActiva = null; 
let filtroAuditoriaActual = 'faltante'; 
let _sincronizandoAuditorias = false;

// 🔄 Helper de sincronización bidireccional (LocalStorage <-> PocketBase)
async function _sincronizarSesionCiegaNube(sesion, eliminar = false) {
    if (typeof pb === 'undefined' || !pb) return false;
    const docId = `SESION_CIEGA_${sesion.id}`;

    try {
        let negocioId = '';
        try {
            negocioId = (typeof negocioIdActual !== 'undefined' && negocioIdActual)
                || localStorage.getItem('negocio_id')
                || localStorage.getItem('pos_negocio_id')
                || (pb.authStore && pb.authStore.model ? (pb.authStore.model.negocio_id || pb.authStore.model.id) : '')
                || '';
            if (!negocioId) {
                const muestra = await pb.collection('historial_auditorias').getList(1, 1, { requestKey: null });
                if (muestra.items && muestra.items[0] && muestra.items[0].negocio_id) {
                    negocioId = muestra.items[0].negocio_id;
                }
            }
        } catch (e) {}

        let existente = null;
        try {
            existente = await pb.collection('historial_auditorias').getFirstListItem(`doc_id="${docId}"`, { requestKey: null });
        } catch (e) {}

        if (eliminar) {
            if (existente) {
                await pb.collection('historial_auditorias').delete(existente.id, { requestKey: null });
            }
            return true;
        }

        const payloadData = {
            ...sesion,
            _pendienteSync: false,
            updatedAt: sesion.updatedAt || Date.now()
        };

        if (existente) {
            await pb.collection('historial_auditorias').update(existente.id, {
                data: payloadData
            }, { requestKey: null });
        } else {
            const nuevoRegistro = {
                doc_id: docId,
                data: payloadData
            };
            if (negocioId) nuevoRegistro.negocio_id = negocioId;
            await pb.collection('historial_auditorias').create(nuevoRegistro, { requestKey: null });
        }
        return true;
    } catch (err) {
        console.warn("⚠️ Sin conexión o error al sincronizar auditoría en nube:", err);
        return false;
    }
}

async function _descargarYFusionarSesionesCiegas() {
    if (typeof pb === 'undefined' || !pb || _sincronizandoAuditorias) return null;
    _sincronizandoAuditorias = true;

    try {
        let locales = JSON.parse(localStorage.getItem('pos_sesiones_inventario') || "[]");

        // 1. Subir primero cualquier conteo/cambio hecho sin internet
        for (let i = 0; i < locales.length; i++) {
            if (locales[i] && locales[i]._pendienteSync) {
                const ok = await _sincronizarSesionCiegaNube(locales[i], false);
                if (ok) locales[i]._pendienteSync = false;
            }
        }

        // 2. Descargar todas las sesiones activas desde PocketBase
        const registrosNube = await pb.collection('historial_auditorias').getFullList({
            filter: 'doc_id ~ "SESION_CIEGA_"',
            sort: '-created',
            requestKey: null
        });

        const mapaFusion = new Map();

        // Cargamos las de la nube
        registrosNube.forEach(reg => {
            if (reg && reg.data && reg.data.id && reg.data.estado !== 'Aplicado') {
                mapaFusion.set(String(reg.data.id), { ...reg.data, _pendienteSync: false });
            }
        });

        // Conservamos locales que aún no suben o tienen cambios más recientes
        locales.forEach(loc => {
            if (!loc || !loc.id || loc.estado === 'Aplicado') return;
            const key = String(loc.id);
            const enNube = mapaFusion.get(key);
            if (!enNube) {
                if (loc._pendienteSync) mapaFusion.set(key, loc);
            } else if ((loc.updatedAt || 0) > (enNube.updatedAt || 0)) {
                mapaFusion.set(key, loc);
            }
        });

        const fusionadas = Array.from(mapaFusion.values()).sort((a, b) => Number(b.id) - Number(a.id));
        localStorage.setItem('pos_sesiones_inventario', JSON.stringify(fusionadas));
        return fusionadas;
    } catch (e) {
        console.warn("⚠️ Modo offline en auditorías:", e);
        return null;
    } finally {
        _sincronizandoAuditorias = false;
    }
}

function _renderizarTablaBorradores(pendientes) {
    // Filtramos por la sucursal actual (si la sesión tiene sucursal registrada)
    const filtradas = pendientes.filter(b => {
        if (!b || b.estado === 'Aplicado') return false;
        if (!b.sucursal || typeof sucursalActual === 'undefined' || !sucursalActual) return true;
        return b.sucursal === sucursalActual;
    });

    sesionesPendientesGlobales = filtradas;

    let tabla = document.getElementById('tablaAuditoriasAdmin'); 
    if (!tabla) return;

    tabla.innerHTML = '';

    let listaCajeros = [];
    if (typeof usuariosData !== 'undefined' && usuariosData) {
        for (let nombreUsuario in usuariosData) {
            let datos = usuariosData[nombreUsuario];
            if (datos && datos.sucursales_permitidas && datos.sucursales_permitidas.includes(sucursalActual)) {
                listaCajeros.push(nombreUsuario);
            }
        }
    }
    if (listaCajeros.length === 0) listaCajeros.push("Admin");

    if (filtradas.length === 0) {
        tabla.innerHTML = '<tr><td colspan="6" style="text-align:center; padding:20px; color:#888;">📋 No hay inventarios pendientes de revisar en esta sucursal.</td></tr>';
        return;
    }

    filtradas.forEach(b => {
        let opcionesCajeros = `<option value="">-- Asignar Revisor --</option>`;
        listaCajeros.forEach(cajero => {
            let selected = b.cajeroAsignado === cajero ? 'selected' : '';
            opcionesCajeros += `<option value="${cajero}" ${selected}>${cajero}</option>`;
        });

        let totalArticulos = (b.conteo && Array.isArray(b.conteo)) ? b.conteo.length : 0;
        let badgeSync = b._pendienteSync ? ' <span title="Pendiente de subir a nube" style="color:#fd7e14;">⏳</span>' : '';

        let fila = document.createElement('tr');
        fila.style.borderBottom = '1px solid #f1f3f5';
        
        fila.innerHTML = `
            <td style="cursor:pointer;" onclick="abrirAuditoriaDetalle(${b.id})">${b.fecha || ''} <br> <small>${b.hora || ''}</small></td>
            <td style="cursor:pointer;" onclick="abrirAuditoriaDetalle(${b.id})"><b>${b.cajeroOrigen || b.cajero || 'Desconocido'}</b>${badgeSync}</td>
            <td style="cursor:pointer;" onclick="abrirAuditoriaDetalle(${b.id})">${totalArticulos} Items</td>
            <td style="cursor:pointer;" onclick="abrirAuditoriaDetalle(${b.id})"><span style="background:#ffc107; color:#856404; padding:3px 8px; border-radius:10px; font-weight:bold; font-size:12px;">${b.estado || 'Pendiente'}</span></td>
            <td>
                <select id="select_cajero_${b.id}" onchange="asignarRevisor(${b.id}, this.value)" style="padding:5px; border-radius:4px; max-width:150px;" ${b.estado === '2da Revisión Lista' ? 'disabled' : ''}>
                    ${opcionesCajeros}
                </select>
            </td>
            <td style="text-align:center;">
                <button onclick="borrarAuditoriaIndividual(${b.id})" style="background:#dc3545; color:white; border:none; padding:5px 8px; border-radius:4px; cursor:pointer;" title="Eliminar reporte">✖</button>
            </td>
        `;
        tabla.appendChild(fila);
    });
}

function cargarBorradoresPendientes() {
    try {
        // 1. Pintado inmediato desde caché local
        let locales = JSON.parse(localStorage.getItem('pos_sesiones_inventario') || "[]");
        _renderizarTablaBorradores(locales);

        // 2. Sincronización en segundo plano con PocketBase para ver reportes de otros dispositivos
        _descargarYFusionarSesionesCiegas().then(fusionadas => {
            if (fusionadas) {
                _renderizarTablaBorradores(fusionadas);
            }
        });
    } catch (error) {
        console.error("Error al renderizar el panel de auditorías:", error);
    }
}

async function asignarRevisor(idBorrador, cajeroElegido) {
    if (!cajeroElegido) return;
    let pendientes = JSON.parse(localStorage.getItem('pos_sesiones_inventario') || "[]");
    let index = pendientes.findIndex(b => String(b.id) === String(idBorrador));

    if (index !== -1) {
        pendientes[index].cajeroAsignado = cajeroElegido;
        pendientes[index].estado = 'Asignado'; 
        pendientes[index].updatedAt = Date.now();
        pendientes[index]._pendienteSync = true;
        localStorage.setItem('pos_sesiones_inventario', JSON.stringify(pendientes));
        
        _renderizarTablaBorradores(pendientes);
        const ok = await _sincronizarSesionCiegaNube(pendientes[index], false);
        if (ok) {
            pendientes[index]._pendienteSync = false;
            localStorage.setItem('pos_sesiones_inventario', JSON.stringify(pendientes));
        }
        alert(`🎯 Auditoría asignada a ${cajeroElegido}`);
    }
}

async function borrarAuditoriaIndividual(idBorrador) {
    if (!confirm("⚠️ ¿Estás seguro de eliminar este reporte?")) return;
    let pendientes = JSON.parse(localStorage.getItem('pos_sesiones_inventario') || "[]");
    pendientes = pendientes.filter(b => String(b.id) !== String(idBorrador));
    localStorage.setItem('pos_sesiones_inventario', JSON.stringify(pendientes));

    if (sesionEnRevisionActiva && String(sesionEnRevisionActiva.id) === String(idBorrador)) {
        document.getElementById('panel_detalle_auditoria').style.display = 'none';
    }
    _renderizarTablaBorradores(pendientes);
    await _sincronizarSesionCiegaNube({ id: idBorrador }, true);
}

async function limpiarTodasLasAuditorias() {
    if (!confirm("🚨 ¿Borrar todos los reportes pendientes?")) return;
    let pendientes = JSON.parse(localStorage.getItem('pos_sesiones_inventario') || "[]");
    localStorage.setItem('pos_sesiones_inventario', JSON.stringify([]));
    document.getElementById('panel_detalle_auditoria').style.display = 'none';
    _renderizarTablaBorradores([]);

    for (const s of pendientes) {
        if (s && s.id) await _sincronizarSesionCiegaNube({ id: s.id }, true);
    }
}

function abrirAuditoriaDetalle(idSesion) {
    sesionEnRevisionActiva = sesionesPendientesGlobales.find(s => String(s.id) === String(idSesion));
    if (!sesionEnRevisionActiva) return;

    document.getElementById('titulo_detalle_auditoria').innerText = `Auditoría: ${sesionEnRevisionActiva.cajeroOrigen || 'Cajero'} (${sesionEnRevisionActiva.fecha})`;
    document.getElementById('badge_auditoria_estado').innerText = sesionEnRevisionActiva.estado;
    document.getElementById('panel_detalle_auditoria').style.display = 'block';

    let chkMaster = document.getElementById('chk_audi_master');
    if(chkMaster) chkMaster.checked = false;

    inyectarMatrizAuditoria();
}

function inyectarMatrizAuditoria() {
    let tbody = document.getElementById('tabla_cruce_auditoria');
    let htmlTabla = "";
    let totalImpactoNeto = 0, costoTotalSistema = 0, costoTotalPerdido = 0;
    let exactos = 0, sobrantes = 0, faltantes = 0;
    let sucAuditoria = sesionEnRevisionActiva.sucursal || sucursalActual;

    if (!window.memoriaFaltantes) window.memoriaFaltantes = new Set();

    sesionEnRevisionActiva.conteo.forEach((item, index) => {
        let prodSistema = inv[item.cod];
        let stockVivoSistema = prodSistema ? ((prodSistema.stock && prodSistema.stock[sucAuditoria]) || 0) : 0;
        let costoProd = prodSistema ? (prodSistema.cos || 0) : 0;

        let stockBaseParaAuditoria = item.stock_congelado !== undefined ? item.stock_congelado : stockVivoSistema;

        let cantFisica = parseFloat(item.can_fisica) || 0;
        let diferencia = cantFisica - stockBaseParaAuditoria;
        let impactoDinero = diferencia * costoProd;

        totalImpactoNeto += impactoDinero;
        costoTotalSistema += (stockBaseParaAuditoria * costoProd);

        let tipo = 'exacto';
        if (diferencia < 0) { tipo = 'faltante'; faltantes++; costoTotalPerdido += Math.abs(impactoDinero); }
        else if (diferencia > 0) { tipo = 'sobrante'; sobrantes++; }
        else { exactos++; }

        item.audi_tipo = tipo;

        if (tipo === filtroAuditoriaActual) {
            let colorDif = diferencia === 0 ? '#28a745' : (diferencia < 0 ? '#dc3545' : '#fd7e14');
            let textDif = diferencia > 0 ? `+${diferencia}` : diferencia;
            let estaMarcado = window.memoriaFaltantes.has(String(item.cod)) ? "checked" : "";

            htmlTabla += `
                <tr style="border-bottom:1px solid #eee;">
                    <td style="padding:12px; text-align:center;">
                        <input type="checkbox" class="chk_item_auditoria" data-index="${index}" onchange="toggleSeleccionFaltante('${item.cod}', this)" ${estaMarcado}>
                    </td>
                    <td style="padding:12px;"><b>${item.nom || 'Desconocido'}</b><br><small style="color:#888;">${item.cod}</small></td>
                    <td style="padding:12px; text-align:center; background:#f8f9fa;">${stockBaseParaAuditoria}</td>
                    <td style="padding:12px; text-align:center; font-weight:bold; color:#17a2b8;">${cantFisica}</td>
                    <td style="padding:12px; text-align:center; font-weight:bold; color:${colorDif};">${textDif}</td>
                    <td style="padding:12px; text-align:right; font-weight:bold;">$${impactoDinero.toFixed(2)}</td>
                </tr>`;
        }
    });

    document.getElementById('count_faltantes').innerText = faltantes;
    document.getElementById('count_sobrantes').innerText = sobrantes;
    document.getElementById('count_exactos').innerText = exactos;
    document.getElementById('audi_val_sistema').innerText = `$${costoTotalSistema.toFixed(2)}`;
    document.getElementById('audi_val_perdida').innerText = `$${costoTotalPerdido.toFixed(2)}`;
    document.getElementById('audi_porcentaje_perdida').innerText = `${(costoTotalSistema > 0 ? (costoTotalPerdido / costoTotalSistema) * 100 : 0).toFixed(2)}%`;
    document.getElementById('audi_total_impacto').innerText = `$${totalImpactoNeto.toFixed(2)}`;

    tbody.innerHTML = htmlTabla || `<tr><td colspan="6" style="padding:30px; text-align:center; color:#888;">No hay productos.</td></tr>`;

    let btnRevision = document.getElementById('btn_mandar_revision');
    let btnAprobar = document.getElementById('btn_aprobar_auditoria');
    if (btnRevision) btnRevision.style.display = filtroAuditoriaActual !== 'exacto' && (faltantes > 0 || sobrantes > 0) ? 'inline-block' : 'none';
    if (btnAprobar) btnAprobar.style.display = 'inline-block';
}

function filtrarTablaAuditoria(tipo) {
    filtroAuditoriaActual = tipo;
    ['faltante', 'sobrante', 'exacto'].forEach(t => {
        let btn = document.getElementById(`tab_audi_${t}`);
        if(btn) {
            btn.style.background = t === tipo ? (t === 'faltante' ? '#dc3545' : (t === 'sobrante' ? '#fd7e14' : '#28a745')) : '#f1f3f5';
            btn.style.color = t === tipo ? 'white' : '#495057';
        }
    });
    inyectarMatrizAuditoria();
}

function seleccionarTodosAuditoria(value) {
    document.querySelectorAll('.chk_item_auditoria:not([disabled])').forEach(chk => chk.checked = value);
}

async function mandarARevisionSecundaria() {
    let checkboxes = document.querySelectorAll('.chk_item_auditoria:checked');
    if(checkboxes.length === 0) return alert("⚠️ Selecciona las casillas de los productos que deseas mandar a recontar.");

    if(!confirm(`¿Deseas mandar estos ${checkboxes.length} artículos a una segunda revisión?`)) return;

    let pendientes = JSON.parse(localStorage.getItem('pos_sesiones_inventario') || "[]");
    let index = pendientes.findIndex(b => String(b.id) === String(sesionEnRevisionActiva.id));

    if (index !== -1) {
        checkboxes.forEach(chk => {
            let idx = parseInt(chk.getAttribute('data-index'));
            let itemMalo = sesionEnRevisionActiva.conteo[idx];
            
            let itemEnFresco = pendientes[index].conteo.find(x => x.cod === itemMalo.cod);
            if (itemEnFresco) {
                itemEnFresco.can_fisica = 0;
                itemEnFresco.requiere_reconteo = true;
            }
        });

        pendientes[index].estado = "Asignado";
        pendientes[index].updatedAt = Date.now();
        pendientes[index]._pendienteSync = true;
        localStorage.setItem("pos_sesiones_inventario", JSON.stringify(pendientes));
        
        sesionesPendientesGlobales = pendientes;
        sesionEnRevisionActiva = pendientes[index];

        const ok = await _sincronizarSesionCiegaNube(pendientes[index], false);
        if (ok) {
            pendientes[index]._pendienteSync = false;
            localStorage.setItem("pos_sesiones_inventario", JSON.stringify(pendientes));
        }
    }

    alert("🔍 Productos enviados a revisión secundaria.\nEl borrador ya está disponible en el dispositivo del cajero.");
    document.getElementById('panel_detalle_auditoria').style.display = 'none';
    cargarBorradoresPendientes();
}

function aprobarYAjustarInventario() {
    if (!sesionEnRevisionActiva) return;

    pedirPinOculto("🔒 Ingrese el PIN de Administrador para guardar:", async function(pass) {
        if (!pass) return; 

        if (!usuariosData || !usuariosData["Admin"] || usuariosData["Admin"].pin !== pass) {
            alert("❌ PIN Incorrecto. Operación cancelada.");
            return;
        }

        if (!confirm("🚨 ¿Está seguro de sobreescribir SÓLO los artículos seleccionados? Los no seleccionados se guardarán para después.")) return;

        let itemsAplicados = [];
        let conteoRestante = []; 
        let sucObjetivo = sesionEnRevisionActiva.sucursal || sucursalActual;

        if (!window.memoriaFaltantes) window.memoriaFaltantes = new Set();
        let casillasVisibles = document.querySelectorAll('.chk_item_auditoria:checked');
        
        casillasVisibles.forEach(casilla => {
            let idx = casilla.getAttribute('data-index');
            if (sesionEnRevisionActiva.conteo[idx]) {
                window.memoriaFaltantes.add(String(sesionEnRevisionActiva.conteo[idx].cod));
            }
        });

        for (let item of sesionEnRevisionActiva.conteo) {
            if (window.memoriaFaltantes.has(String(item.cod))) {
                
                let pOriginal = inv[item.cod] || {};
                let codMaestro = (pOriginal.grupo && inv[pOriginal.grupo]) ? pOriginal.grupo : item.cod;
                let prod = inv[codMaestro] || pOriginal;

                if (prod && prod.nom) {
                    let stockActualEnVivo = prod.stock ? (parseFloat(prod.stock[sucObjetivo]) || 0) : 0;
                    let stockCongelado = item.stock_congelado !== undefined ? parseFloat(item.stock_congelado) : stockActualEnVivo;
                    let conteoDelCajero = parseFloat(item.can_fisica) || 0;
                    
                    let ajusteMatematico = parseFloat((conteoDelCajero - stockCongelado).toFixed(3));
                    let stockFinalCalculado = parseFloat((stockActualEnVivo + ajusteMatematico).toFixed(3));

                    if (!prod.stock) prod.stock = {};
                    prod.stock[sucObjetivo] = stockFinalCalculado;
                    prod.updatedAt = Date.now();

                    if (typeof pb !== 'undefined' && codMaestro) {
                        (async () => {
                            try {
                                let idBuscar = String(codMaestro);
                                let pNube = await pb.collection('inventario').getFirstListItem(`doc_id="${idBuscar}"`);
                                
                                if (pNube.data) {
                                    if (!pNube.data.stock) pNube.data.stock = {};
                                    pNube.data.stock[sucObjetivo] = (parseFloat(pNube.data.stock[sucObjetivo]) || 0) + ajusteMatematico;
                                    pNube.data.updatedAt = Date.now();
                                    
                                    await pb.collection('inventario').update(pNube.id, pNube);
                                }
                            } catch(e) { console.warn("Error al subir a PB background " + codMaestro, e); }
                        })();
                    } else if (typeof db !== 'undefined' && codMaestro) {
                        (async () => {
                            try {
                                let docSnap = await db.collection("inventario").doc(String(codMaestro)).get();
                                if (docSnap.exists) {
                                    let pNube = docSnap.data();
                                    if (!pNube.stock) pNube.stock = {};
                                    if (!pNube.inv_sucursales) pNube.inv_sucursales = {};
                                    
                                    if (pNube.stock[sucObjetivo] !== undefined) pNube.stock[sucObjetivo] = (parseFloat(pNube.stock[sucObjetivo]) || 0) + ajusteMatematico;
                                    else if (pNube.inv_sucursales[sucObjetivo] !== undefined) pNube.inv_sucursales[sucObjetivo] = (parseFloat(pNube.inv_sucursales[sucObjetivo]) || 0) + ajusteMatematico;
                                    else if (pNube.can !== undefined) pNube.can += ajusteMatematico;
                                    
                                    pNube.updatedAt = Date.now();
                                    await db.collection("inventario").doc(String(codMaestro)).set(pNube);
                                }
                            } catch(e) { console.warn("Error al subir a FB background " + codMaestro, e); }
                        })();
                    }

                    if (typeof registrarEnKardex === 'function') {
                        let nomAnotar = item.nom || pOriginal.nom || prod.nom || "Desconocido";
                        registrarEnKardex(codMaestro, nomAnotar, "AUDITORÍA INVENTARIO", ajusteMatematico, prod.pv || 0, prod.cos || 0, stockActualEnVivo, stockFinalCalculado);
                    }

                    itemsAplicados.push({
                        cod: codMaestro, nom: prod.nom || "Desconocido",
                        stock_anterior: stockActualEnVivo, stock_nuevo: stockFinalCalculado, diferencia: ajusteMatematico
                    });
                    
                    window.memoriaFaltantes.delete(String(item.cod));
                }
            } else {
                conteoRestante.push(item);
            }
        }

        if (itemsAplicados.length === 0) return alert("⚠️ No seleccionaste ninguna casilla. El inventario no cambió.");

        let registroHistorico = {
            id_sesion: sesionEnRevisionActiva.id || Date.now(),
            fecha_aplicacion: new Date().toLocaleString(),
            sucursal: sucObjetivo,
            usuario_aprobador: "Admin",
            articulos_modificados: itemsAplicados
        };

        if (typeof db !== 'undefined') {
            db.collection("historial_auditorias").doc("AUDIT_PARCIAL_" + Date.now()).set(registroHistorico).catch(e=>console.warn(e));
        }

        let pendientes = JSON.parse(localStorage.getItem('pos_sesiones_inventario') || "[]");
        let idxSesion = pendientes.findIndex(b => String(b.id) === String(sesionEnRevisionActiva.id));
        
        if (idxSesion !== -1) {
            if (conteoRestante.length === 0) {
                const sesionCerrada = { ...pendientes[idxSesion] };
                pendientes.splice(idxSesion, 1);
                document.getElementById('panel_detalle_auditoria').style.display = 'none';
                await _sincronizarSesionCiegaNube(sesionCerrada, true);
            } else {
                pendientes[idxSesion].conteo = conteoRestante;
                pendientes[idxSesion].updatedAt = Date.now();
                pendientes[idxSesion]._pendienteSync = true;
                sesionEnRevisionActiva.conteo = conteoRestante;
                const ok = await _sincronizarSesionCiegaNube(pendientes[idxSesion], false);
                if (ok) pendientes[idxSesion]._pendienteSync = false;
            }
            try { localStorage.setItem('pos_sesiones_inventario', JSON.stringify(pendientes)); } catch(e){}
        }

        try { localStorage.setItem("pos_precision_v6", JSON.stringify(inv)); } catch(e){}

        alert(`✅ Éxito. Se actualizaron ${itemsAplicados.length} artículos.\nFaltan ${conteoRestante.length} por revisar.`);
        
        if (typeof cargarBorradoresPendientes === 'function') cargarBorradoresPendientes();
        if (typeof renderI === 'function') renderI(); 
        
        if (conteoRestante.length > 0) document.getElementById('panel_detalle_auditoria').style.display = 'none';
    }); 
}
// ======================================================================
// 📦 MÓDULO DE INVENTARIO CIEGO (FASE 1: CAJERO UNIFICADO MULTI-ESCANER)
// ======================================================================
let idRevisionActivaCajero = null;
let conteoActualCiego = [];
let html5QrcodeScannerCiego = null;
let modoCamaraCiegoActivo = false; // 🧠 Variable memoria: Recuerda si el cajero está usando la cámara

async function abrirModalInventarioCiego() {
    document.getElementById('modalInventarioCiego').style.display = 'flex';
    
    conteoActualCiego = [];
    idRevisionActivaCajero = null;
    modoCamaraCiegoActivo = false;

    let cajeroSesionActual = usuarioActual ? usuarioActual.trim() : 'Desconocido'; 
    let tituloModal = document.getElementById('modalInventarioCiegoTitulo');
    if (tituloModal) tituloModal.innerText = `📦 Escaneo con Celular / Pistola`;

    // 1. Revisamos caché local y sincronizamos con nube por si el Admin asignó tarea desde otro dispositivo
    let pendientes = JSON.parse(localStorage.getItem('pos_sesiones_inventario') || "[]");
    if (typeof _descargarYFusionarSesionesCiegas === 'function') {
        const fusionadas = await _descargarYFusionarSesionesCiegas();
        if (fusionadas) pendientes = fusionadas;
    }

    let revisionPendiente = pendientes.find(b => b.cajeroAsignado === cajeroSesionActual && b.estado === 'Asignado');

    if (revisionPendiente) {
        idRevisionActivaCajero = revisionPendiente.id;
        if (tituloModal) tituloModal.innerText = `📋 Segunda Revisión - Control Asignado`;
        conteoActualCiego = revisionPendiente.conteo.filter(item => item.requiere_reconteo === true);
        alert("🚨 ¡ATENCIÓN! El Administrador te asignó recontar en específico los productos que aparecen en la lista.");
    }
    
    actualizarTablaCiego();
    
    setTimeout(() => {
        let input = document.getElementById('input_escaneo_ciego');
        if(input) { input.value = ''; input.focus(); }
    }, 200);
}

// 🪄 FUNCIÓN DEL ENTER DE LA CANTIDAD: Decide a dónde regresar el foco según el modo activo
function regresarAlEscaner(e) {
    if (e.key === 'Enter') {
        e.preventDefault();
        
        // 1. Siempre limpiamos y enfocamos el input manual/pistola láser por seguridad
        let inputEscaner = document.getElementById('input_escaneo_ciego');
        if (inputEscaner) { 
            inputEscaner.value = ''; 
            inputEscaner.focus(); 
        }

        // 2. ⚡ LA MAGIA: Si el modo cámara estaba activo, la re-encendemos automáticamente para el siguiente artículo
        if (modoCamaraCiegoActivo) {
            encenderCamaraCiego();
        }
    }
}

// FUNCIÓN UNIFICADA DE BÚSQUEDA: Inserta el producto y brinca el cursor a la cantidad
function ejecutarEscaneoDirecto(cod) {
    cod = String(cod).trim();
    if (!cod) return;

    if (typeof inv === 'undefined' || !inv) {
        alert("❌ Error: Catálogo de productos no disponible.");
        return;
    }

    let productoOriginal = inv[cod]; 
    if (!productoOriginal) {
        alert(`⚠️ El código [${cod}] no existe en tu catálogo.`);
        let input = document.getElementById('input_escaneo_ciego');
        if (input) { input.value = ''; input.focus(); }
        return;
    }

    // 🌟 MAGIA MAESTRO-ESPEJO: Detectar y desviar al Jefe
    let productoFinal = productoOriginal;
    let codFinal = cod;
    
    if (productoOriginal.grupo && inv[productoOriginal.grupo]) {
        let pMaestro = inv[productoOriginal.grupo];
        
        // Avisamos al cajero del desvío
        alert(`⚠️ CÓDIGO DEPENDIENTE DETECTADO\n\n"${productoOriginal.nom}" depende de otro producto.\n\nEl conteo se sumará a su Producto Maestro:\n👉 ${pMaestro.nom}`);
        
        // Hacemos el cambiazo
        productoFinal = pMaestro;
        codFinal = productoOriginal.grupo;
    }

    // Buscamos si el producto (ahora el final) ya estaba en la lista del conteo actual
    let existe = conteoActualCiego.find(item => item.cod === codFinal);
    let indexAEditar;

    if (existe) {
        indexAEditar = conteoActualCiego.indexOf(existe);
    } else {
        conteoActualCiego.push({
            cod: codFinal,
            nom: productoFinal.nom || 'Desconocido',
            can_fisica: 1 // Arranca en 1 por defecto
        });
        indexAEditar = conteoActualCiego.length - 1;
    }

    // Limpiamos la caja de texto para que esté lista para el siguiente escaneo
    let input = document.getElementById('input_escaneo_ciego');
    if (input) { input.value = ''; }

    // Redibujamos la tabla para pintar la nueva fila
    actualizarTablaCiego();

    // Mandamos el cursor directo a la celda de cantidad y seleccionamos el texto para sobreescribir rápido
    setTimeout(() => {
        let inputCantidad = document.getElementById(`cant_ciego_${indexAEditar}`);
        if (inputCantidad) {
            inputCantidad.focus();    
            inputCantidad.select();   
        }
    }, 100); 
}

function actualizarTablaCiego() {
    let tbody = document.getElementById('lista_escaneo_ciego');
    if (!tbody) return;

    let html = '';
    conteoActualCiego.forEach((item, index) => {
        html += `
            <tr style="border-bottom:1px solid #eee;">
                <td style="padding:10px; text-align:left;"><b>${item.nom}</b><br><small style="color:#888;">${item.cod}</small></td>
                <td style="padding:10px; text-align:center;">
                    <input type="number" 
                           id="cant_ciego_${index}" 
                           value="${item.can_fisica}" 
                           onchange="modificarCantCiego(${index}, this.value)" 
                           onkeydown="regresarAlEscaner(event)"
                           style="width:70px; text-align:center; padding:5px; font-size:16px; font-weight:bold; color:#0d6efd; border:1px solid #ccc; border-radius:4px;">
                </td>
                <td style="padding:10px; text-align:center;">
                    <button onclick="eliminarItemCiego(${index})" style="background:none; border:none; cursor:pointer; color:#dc3545; font-size:16px;">✖</button>
                </td>
            </tr>`;
    });
    tbody.innerHTML = html;
}

function agregarProductoCiegoManual(codigo) {
    // Redirige al motor unificado directo
    ejecutarEscaneoDirecto(codigo);
}

function modificarCantCiego(index, val) {
    let cant = parseFloat(val);
    if (isNaN(cant) || cant < 0) cant = 0;
    conteoActualCiego[index].can_fisica = cant;
}

function eliminarItemCiego(index) {
    conteoActualCiego.splice(index, 1);
    actualizarTablaCiego();
}

async function enviarInventarioCiego() {
    if (conteoActualCiego.length === 0) return alert("⚠️ No has escaneado ningún producto.");
    let pendientes = JSON.parse(localStorage.getItem('pos_sesiones_inventario') || "[]");

    // 📸 Foto del stock del sistema en este instante exacto
    conteoActualCiego.forEach(item => {
        if (item.stock_congelado === undefined) {
            let prod = inv[item.cod];
            item.stock_congelado = prod && prod.stock ? (prod.stock[sucursalActual] || 0) : 0;
        }
    });

    if (idRevisionActivaCajero) {
        let index = pendientes.findIndex(b => String(b.id) === String(idRevisionActivaCajero));
        if (index !== -1) {
            conteoActualCiego.forEach(itemAuditado => {
                let itemOriginal = pendientes[index].conteo.find(x => x.cod === itemAuditado.cod);
                if (itemOriginal) {
                    itemOriginal.can_fisica = itemAuditado.can_fisica;
                    delete itemOriginal.requiere_reconteo; 
                }
            });

            pendientes[index].estado = '2da Revisión Lista';
            pendientes[index].updatedAt = Date.now();
            pendientes[index]._pendienteSync = true;
            localStorage.setItem('pos_sesiones_inventario', JSON.stringify(pendientes));

            const ok = await _sincronizarSesionCiegaNube(pendientes[index], false);
            if (ok) {
                pendientes[index]._pendienteSync = false;
                localStorage.setItem('pos_sesiones_inventario', JSON.stringify(pendientes));
            }
            alert("✅ ¡Segunda revisión enviada con éxito!");
        }
    } else {
        let cajeroActivo = usuarioActual ? usuarioActual.trim() : 'Desconocido';
        let nuevoBorrador = {
            id: Date.now(),
            sucursal: sucursalActual || '',
            cajeroOrigen: cajeroActivo,
            cajeroAsignado: null,
            fecha: new Date().toLocaleDateString(),
            hora: new Date().toLocaleTimeString(),
            estado: 'Pendiente',
            updatedAt: Date.now(),
            _pendienteSync: true,
            conteo: conteoActualCiego
        };
        pendientes.push(nuevoBorrador);
        localStorage.setItem('pos_sesiones_inventario', JSON.stringify(pendientes));

        const ok = await _sincronizarSesionCiegaNube(nuevoBorrador, false);
        if (ok) {
            nuevoBorrador._pendienteSync = false;
            localStorage.setItem('pos_sesiones_inventario', JSON.stringify(pendientes));
        }
        alert(ok ? "✅ ¡Conteo enviado a Auditoría y sincronizado en la nube!" : "✅ ¡Conteo guardado localmente! Se subirá a la nube en cuanto vuelva el internet.");
    }

    cerrarModalInventarioCiego();
}
function cerrarModalInventarioCiego() {
    modoCamaraCiegoActiva = false;
    apagarCamaraCiego();
    document.getElementById('modalInventarioCiego').style.display = 'none';
    conteoActualCiego = [];
    actualizarTablaCiego();
    idRevisionActivaCajero = null;
    if (typeof cargarBorradoresPendientes === 'function') cargarBorradoresPendientes();
}

function encenderCamaraCiego() {
    let contenedorCamara = document.getElementById('lector_camara_ciego');
    if(!contenedorCamara) return;
    contenedorCamara.style.display = 'block';

    modoCamaraCiegoActivo = true; // 🔥 Encendemos el interruptor de memoria

    html5QrcodeScannerCiego = new Html5Qrcode("lector_camara_ciego");
    html5QrcodeScannerCiego.start(
        { facingMode: "environment" }, 
        {
            fps: 20,
            qrbox: { width: 280, height: 130 },
            formatsToSupport: [ 
                Html5QrcodeSupportedFormats.EAN_13, 
                Html5QrcodeSupportedFormats.EAN_8, 
                Html5QrcodeSupportedFormats.CODE_128,
                Html5QrcodeSupportedFormats.UPC_A
            ]
        },
        (codigoDetectado) => {
            if (navigator.vibrate) navigator.vibrate(80);
            
            // Pausamos el lector de video en la pantalla para procesar la celda
            if (html5QrcodeScannerCiego) {
                html5QrcodeScannerCiego.stop().then(() => {
                    document.getElementById('lector_camara_ciego').style.display = 'none';
                    html5QrcodeScannerCiego = null;
                    
                    // Mandamos el código al flujo directo (foco en celda)
                    ejecutarEscaneoDirecto(codigoDetectado);
                }).catch(err => console.error(err));
            }
        },
        (error) => { /* Silenciar errores de lectura */ }
    ).catch(err => console.warn("Camara bloqueada o sin permisos.", err));
}

function apagarCamaraCiego() {
    // Si el usuario da clic al botón rojo "Apagar", cancelamos la memoria de la cámara
    if (arguments.length === 0 || arguments[0] !== 'automatico') {
        modoCamaraCiegoActivo = false;
    }
    if (html5QrcodeScannerCiego) {
        html5QrcodeScannerCiego.stop().then(() => {
            let lector = document.getElementById('lector_camara_ciego');
            if(lector) lector.style.display = 'none';
            html5QrcodeScannerCiego = null;
        }).catch(err => console.error(err));
    }
}

// 🎯 CONTROLADOR BLINDADO RAÍZ DE TECLADO PARA EL INPUT PRINCIPAL
document.addEventListener("DOMContentLoaded", () => { conectarInputCiegoManual(); });
setTimeout(conectarInputCiegoManual, 1200);

function conectarInputCiegoManual() {
    let inputCiego = document.getElementById('input_escaneo_ciego');
    if (inputCiego) {
        // Asignación directa evita duplicaciones
        inputCiego.onkeydown = function(event) {
            if (event.key === 'Enter' || event.keyCode === 13) {
                event.preventDefault(); 
                let codigoEscaneado = this.value.trim();
                if (codigoEscaneado) ejecutarEscaneoDirecto(codigoEscaneado);
            }
        };
    }
}
// Aseguramos la recarga del trigger de pestañas de Admin
let btnAudiTab = document.getElementById('btn_audi-tab');
if(btnAudiTab) { btnAudiTab.addEventListener('click', () => { cargarBorradoresPendientes(); }); }
// 👥 FUNCIÓN CONTROLADORA: Llena el menú de clientes fiados con datos frescos
function actualizarSelectClientesCobro() {
    let selectAbono = document.getElementById('m_cliente_select');
    if (!selectAbono) return;
    
    let selectHtml = '<option value="">-- Selecciona Cliente a Fiar --</option>';
    let count = 0;
    
    Object.keys(clientes).forEach(tel => {
        let c = clientes[tel];
        // Validamos que pertenezca a la sucursal activa
        if (c && (c.sucursal === sucursalActual || (!c.sucursal && sucursalActual === 'Matriz'))) {
            selectHtml += `<option value="${tel}">👤 ${c.nom} (${tel})</option>`;
            count++;
        }
    });
    
    selectAbono.innerHTML = selectHtml;
    console.log(`👥 Buscador de Créditos: ${count} clientes cargados en el menú.`);
}
// ==========================================
// 🛡️ ESCUDO ANTI-CIERRE ACCIDENTAL
// ==========================================
window.addEventListener('beforeunload', function (e) {
    // 1. Verificamos si hay productos en el carrito de ventas
    let hayVentaActiva = (typeof carV !== 'undefined' && carV.length > 0);
    
    // 2. Verificamos si hay productos en tu variable de compras 
    // (Si tu variable de compras se llama diferente a 'carC', cámbiala aquí)
    let hayCompraActiva = (typeof carC !== 'undefined' && carC.length > 0);

    // Si hay algo a medias, activamos la alarma
    if (hayVentaActiva || hayCompraActiva) {
        // Bloquea el cierre o retroceso inmediato
        e.preventDefault();
        // Lanza el mensaje de advertencia del navegador
        e.returnValue = 'Tienes una venta o compra en proceso. ¿Seguro que quieres salir y perder los datos?';
    }
});
function pedirPinOculto(mensaje, callback) {
    // Creamos una pantalla oscura de fondo
    let fondo = document.createElement('div');
    fondo.style.cssText = "position:fixed; top:0; left:0; width:100%; height:100%; background:rgba(0,0,0,0.6); z-index:9999; display:flex; align-items:center; justify-content:center;";

    // Creamos la cajita blanca
    let caja = document.createElement('div');
    caja.style.cssText = "background:white; padding:25px; border-radius:10px; box-shadow:0 4px 15px rgba(0,0,0,0.2); text-align:center; min-width:300px; font-family:sans-serif;";

    // Título
    let titulo = document.createElement('h3');
    titulo.innerText = mensaje;
    titulo.style.cssText = "margin-top:0; color:#333; font-size:16px;";

    // Input de contraseña (aquí está la magia para que salgan asteriscos)
    let input = document.createElement('input');
    input.type = "password"; 
    input.placeholder = "****";
    input.style.cssText = "width:90%; padding:10px; margin:15px 0; border:2px solid #007bff; border-radius:5px; font-size:24px; text-align:center; letter-spacing: 5px;";

    // Botones
    let divBotones = document.createElement('div');
    let btnCancelar = document.createElement('button');
    btnCancelar.innerText = "Cancelar";
    btnCancelar.style.cssText = "padding:10px 15px; margin-right:10px; cursor:pointer; background:#dc3545; color:white; border:none; border-radius:5px; font-weight:bold;";
    
    let btnAceptar = document.createElement('button');
    btnAceptar.innerText = "Confirmar";
    btnAceptar.style.cssText = "padding:10px 15px; cursor:pointer; background:#28a745; color:white; border:none; border-radius:5px; font-weight:bold;";

    // Qué hacen los botones
    btnCancelar.onclick = () => { document.body.removeChild(fondo); callback(null); };
    btnAceptar.onclick = () => { document.body.removeChild(fondo); callback(input.value); };
    input.onkeypress = (e) => { if (e.key === 'Enter') btnAceptar.click(); }; // Permite dar Enter

    divBotones.appendChild(btnCancelar);
    divBotones.appendChild(btnAceptar);
    caja.appendChild(titulo);
    caja.appendChild(input);
    caja.appendChild(divBotones);
    fondo.appendChild(caja);
    document.body.appendChild(fondo);

    // Seleccionamos la caja automáticamente para que puedas escribir de inmediato
    input.focus(); 
}
async function mostrarEstadisticasAuditoria() {
    if (typeof db === 'undefined') {
        return alert("⚠️ La base de datos en la nube no está conectada.");
    }

    let modalId = "modalKPIsAuditoria";
    let modal = document.getElementById(modalId);
    if (!modal) {
        modal = document.createElement('div');
        modal.id = modalId;
        modal.className = "modal";
        modal.style.zIndex = "9999";
        document.body.appendChild(modal);
    }

    modal.innerHTML = `<div class="modal-content" style="width:500px; text-align:center;">
        <h3 style="color:var(--info); margin-top:0;">📊 Analizando Historial...</h3>
        <p>Descargando datos de la nube...</p>
    </div>`;
    modal.style.display = 'block';

    try {
        let snapshot = await db.collection("historial_auditorias").get();
        
        let mesActual = new Date().getMonth();
        let anioActual = new Date().getFullYear();
        
        let totalModificados = 0;
        let auditoriasDelMes = 0;

        // 🧮 Contadores específicos para los porcentajes
        let totalItemsAuditados = 0;
        let cantExactos = 0;
        let cantSobrantes = 0;
        let cantFaltantes = 0;

        snapshot.forEach(doc => {
            let data = typeof doc.data === 'function' ? doc.data() : (doc.data || doc);
            if (!data || Object.keys(data).length === 0) return;

            let idReal = doc.id || doc.doc_id || "";
            let numerosEnId = idReal.match(/\d+/);
            let timestamp = numerosEnId ? parseInt(numerosEnId[0]) : null;
            
            let fechaDoc = null;
            if (timestamp && !isNaN(timestamp) && String(timestamp).length >= 10) {
                fechaDoc = new Date(timestamp);
            } else if (data.fecha_aplicacion) {
                fechaDoc = new Date(data.fecha_aplicacion);
            } else {
                fechaDoc = new Date(); 
            }
            
            if (fechaDoc && !isNaN(fechaDoc.getTime())) {
                if (fechaDoc.getMonth() === mesActual && fechaDoc.getFullYear() === anioActual) {
                    auditoriasDelMes++;
                    if (data.articulos_modificados && Array.isArray(data.articulos_modificados)) {
                        totalModificados += data.articulos_modificados.length;

                        // Clasificamos cada artículo archivado para sacar la estadística real
                        data.articulos_modificados.forEach(item => {
                            totalItemsAuditados++;
                            let dif = parseFloat(item.diferencia) || 0;
                            if (dif < 0) cantFaltantes++;
                            else if (dif > 0) cantSobrantes++;
                            else cantExactos++;
                        });
                    }
                }
            }
        });

        // 🧮 Cálculo matemático de porcentajes %
        let pctExactos = totalItemsAuditados > 0 ? ((cantExactos / totalItemsAuditados) * 100).toFixed(1) : "0.0";
        let pctSobrantes = totalItemsAuditados > 0 ? ((cantSobrantes / totalItemsAuditados) * 100).toFixed(1) : "0.0";
        let pctFaltantes = totalItemsAuditados > 0 ? ((cantFaltantes / totalItemsAuditados) * 100).toFixed(1) : "0.0";

        // HTML final del Dashboard con desglose de porcentajes integrado
        modal.innerHTML = `
        <div class="modal-content" style="width:600px; border-top: 4px solid var(--info); max-height:90vh; overflow-y:auto;">
            <h2 style="margin-top:0; color:#333;">📈 Rendimiento de Inventario</h2>
            <p style="color:#666; font-size:14px; margin-bottom:20px;">Estadísticas globales del mes en curso</p>
            
            <div style="display:flex; justify-content:space-between; gap:15px; margin-bottom:25px;">
                <div style="flex:1; background:#f8f9fa; padding:15px; border-radius:8px; border-left:4px solid #17a2b8;">
                    <h4 style="margin:0; color:#666; font-size:12px; text-transform:uppercase;">Auditorías Realizadas</h4>
                    <span style="font-size:32px; font-weight:bold; color:#333;">${auditoriasDelMes}</span>
                </div>
                <div style="flex:1; background:#f8f9fa; padding:15px; border-radius:8px; border-left:4px solid #dc3545;">
                    <h4 style="margin:0; color:#666; font-size:12px; text-transform:uppercase;">Artículos Asentados</h4>
                    <span style="font-size:32px; font-weight:bold; color:#333;">${totalModificados}</span>
                </div>
            </div>

            <h3 style="margin: 20px 0 10px 0; color:#495057; font-size:16px; text-align:left; border-bottom:1px solid #ddd; padding-bottom:5px;">📊 Composición de Diferencias</h3>
            
            <div style="display:flex; flex-direction:column; gap:12px; margin-bottom:25px; text-align:left;">
                
                <div>
                    <div style="display:flex; justify-content:space-between; font-size:13px; font-weight:bold; color:#28a745; margin-bottom:4px;">
                        <span>✅ Coincidencias Exactas (${cantExactos} pzas)</span>
                        <span>${pctExactos}%</span>
                    </div>
                    <div style="width:100%; background:#e9ecef; height:12px; border-radius:10px; overflow:hidden;">
                        <div style="width:${pctExactos}%; background:#28a745; height:100%; transition:width 0.5s;"></div>
                    </div>
                </div>

                <div>
                    <div style="display:flex; justify-content:space-between; font-size:13px; font-weight:bold; color:#fd7e14; margin-bottom:4px;">
                        <span>➕ Artículos Sobrantes (${cantSobrantes} pzas)</span>
                        <span>${pctSobrantes}%</span>
                    </div>
                    <div style="width:100%; background:#e9ecef; height:12px; border-radius:10px; overflow:hidden;">
                        <div style="width:${pctSobrantes}%; background:#fd7e14; height:100%; transition:width 0.5s;"></div>
                    </div>
                </div>

                <div>
                    <div style="display:flex; justify-content:space-between; font-size:13px; font-weight:bold; color:#dc3545; margin-bottom:4px;">
                        <span>❌ Mercancía Faltante (Merma) (${cantFaltantes} pzas)</span>
                        <span>${pctFaltantes}%</span>
                    </div>
                    <div style="width:100%; background:#e9ecef; height:12px; border-radius:10px; overflow:hidden;">
                        <div style="width:${pctFaltantes}%; background:#dc3545; height:100%; transition:width 0.5s;"></div>
                    </div>
                </div>

            </div>

            <div style="background:#fff3cd; border-radius:8px; padding:15px; text-align:left; font-size:13px; color:#856404; border:1px solid #ffeeba;">
                💡 <b>Métrica de Control Operativo:</b> Tu meta ideal es mantener el porcentaje de <b>Coincidencias Exactas</b> por encima del 90%. El porcentaje de faltantes representa pérdida directa en tu anaquel.
            </div>

            <button class="btn-final" style="background:var(--info); width:100%; margin-top:20px; font-size:16px;" onclick="document.getElementById('${modalId}').style.display='none'">CERRAR PANEL</button>
        </div>`;

    } catch (error) {
        console.error("Error al obtener estadísticas: ", error);
        modal.innerHTML = `<div class="modal-content" style="width:400px; text-align:center;">
            <h3 style="color:red;">❌ Error de Conexión</h3>
            <p>No se pudo descargar el historial.</p>
            <button class="btn-final" style="background:#333; margin-top:15px;" onclick="document.getElementById('${modalId}').style.display='none'">Cerrar</button>
        </div>`;
    } 
}


    
// ====================================================================
// === 📖 HISTORIAL DE CLIENTES Y BÚSQUEDA DE TICKETS ===
// ====================================================================
window.clienteActivoHistorial = null; // 🌟 Rastreador global

window.abrirHistorialCli = function(tel) {
    let c = clientes[tel]; 
    if(!c) return;

    window.clienteActivoHistorial = tel; // Memorizamos quién está abierto

    document.getElementById('hist_cli_nom').innerText = c.nom; 
    document.getElementById('hist_cli_saldo').innerText = (parseFloat(c.saldo) || 0).toFixed(2);
    
    let html = (c.historial || []).map(h => {
        // Aseguramos detectar bien devoluciones parciales como abonos
        let esAbono = String(h.tipo).includes('Abono');
        let colorMonto = esAbono ? 'var(--s, #28a745)' : 'var(--danger, #dc3545)';
        let signo = esAbono ? '-' : '+';
        
        let btnTicket = h.id_venta ? `<button onclick="window.verTicketDesdeHistorial('${h.id_venta}', this)" style="background:#0d6efd; color:white; border:none; padding:6px 12px; border-radius:4px; cursor:pointer; font-weight:bold;">🧾 Ver Ticket</button>` : '---';

        return `<tr style="border-bottom: 1px solid #eee;">
            <td style="padding: 10px;">${h.fecha} <br> <small style="color:#888;">${h.hora}</small></td>
            <td><b>${h.tipo}</b></td>
            <td>${h.detalle}</td>
            <td style="text-align:right; font-weight:bold; color:${colorMonto};">${signo}$${(parseFloat(h.monto)||0).toFixed(2)}</td>
            <td style="text-align:center;">${btnTicket}</td>
        </tr>`;
    }).join('') || '<tr><td colspan="5" style="text-align:center; padding: 20px; color:#888;">Este cliente aún no tiene movimientos de crédito.</td></tr>';
    
    document.getElementById('hist_cli_lista').innerHTML = html;
    document.getElementById('modalHistorialCli').style.display = 'block';
};

window.verTicketDesdeHistorial = async function(idVenta, btnElement) {
    let indiceLocal = ventas.findIndex(v => String(v.id) === String(idVenta));
    
    if (indiceLocal !== -1) {
        visorIndices = ventas.map((v, idx) => ({...v, indexGlobal: idx})).filter(v => String(v.id) === String(idVenta));
        if(visorIndices.length > 0) {
            currentVisorPos = 0;
            renderVisorActivo();
            document.getElementById('modalHistorialCli').style.display = 'none'; 
            document.getElementById('modalVisor').style.display = 'block'; 
        }
    } else {
        try {
            let textoOriginal = btnElement.innerText;
            btnElement.innerText = "⏳ Buscando...";
            btnElement.disabled = true;

            let record = await pb.collection('ventas').getFirstListItem(`doc_id="${idVenta}"`);
            
            ventas.push(record.data);
            visorIndices = [{ ...record.data, indexGlobal: ventas.length - 1 }];
            currentVisorPos = 0;
            
            renderVisorActivo();
            document.getElementById('modalHistorialCli').style.display = 'none';
            document.getElementById('modalVisor').style.display = 'block';
            
            btnElement.innerText = textoOriginal;
            btnElement.disabled = false;
        } catch (err) {
            alert("❌ No se encontró el ticket en la nube. Puede que haya sido eliminado permanentemente.");
            btnElement.innerText = "Desconocido";
        }
    }
}; // <--- ESTAS TRES LÍNEAS FINALES SON LAS QUE TE FALTABAN PARA QUE EL ARCHIVO NO MARCARA ERROR
// ====================================================================
// === 🏆 MOTOR ANALÍTICO: TOP 10 PRODUCTOS DINÁMICO ===
// ====================================================================
let ultimoHashTopProductos = {}; // Memoria RAM temporal para los cambios de pestaña rápido

window.dibujarTopProductos = function(topProductosHash) {
    // Si nos pasan un hash nuevo, lo guardamos en el almacén, si no, usamos el viejo
    if (topProductosHash) ultimoHashTopProductos = topProductosHash;
    
    let tbody = document.getElementById('kpi_tabla_top_productos');
    if (!tbody) return;

    let lista = Object.values(ultimoHashTopProductos);

    if (lista.length === 0) {
        tbody.innerHTML = `<tr><td colspan="5" style="text-align:center; padding:20px; color:#999;">No hay datos de artículos vendidos en este periodo.</td></tr>`;
        return;
    }

    // 🧮 ORDENAMIENTO FINANCIERO DINÁMICO
    lista.sort((a, b) => {
        if (filtroTopActual === 'ingreso') return b.total - a.total; // Mayor ingreso monetario
        if (filtroTopActual === 'ganancia') return b.ganancia - a.ganancia; // Mayor rentabilidad
        return b.cantidad - a.cantidad; // Mayor rotación de piezas (Por defecto)
    });

    // Tomamos únicamente los mejores 10
    let top10 = lista.slice(0, 10);

    let html = top10.map((p, i) => {
        // Resaltamos visualmente las filas del podio (1, 2 y 3)
        let medalla = i === 0 ? '🥇' : (i === 1 ? '🥈' : (i === 2 ? '🥉' : `${i + 1}`));
        let estiloFila = i < 3 ? 'font-weight: bold; background: #fdfbf7;' : '';

        return `<tr style="${estiloFila} border-bottom: 1px solid #f1f3f5;">
            <td style="padding:10px; text-align:center;">${medalla}</td>
            <td style="padding:10px;"><b>${p.nombre}</b></td>
            <td style="padding:10px; text-align:center; color:#0d6efd;">${Math.round(p.cantidad * 100) / 100}</td>
            <td style="padding:10px; text-align:right; color:var(--s); font-weight:bold;">$${(p.total || 0).toFixed(2)}</td>
            <td style="padding:10px; text-align:right; color:#6f42c1; font-weight:bold;">$${(p.ganancia || 0).toFixed(2)}</td>
        </tr>`;
    }).join('');

    tbody.innerHTML = html;
};

window.cambiarFiltroTop = function(nuevoFiltro) {
    filtroTopActual = nuevoFiltro;
    
    // Cambiar estilos de los botones activados
    ['cantidad', 'ingreso', 'ganancia'].forEach(t => {
        let btn = document.getElementById(`btn_top_${t}`);
        if(btn) {
            btn.style.background = t === nuevoFiltro ? 'var(--p)' : 'transparent';
            btn.style.color = t === nuevoFiltro ? 'white' : '#495057';
        }
    });
    
    // Redibujar la tabla con el orden solicitado al momento
    window.dibujarTopProductos();
};
// Variable global para controlar la sesión activa
window.sesionCajaActual = null;



// 2. Función para Abrir Turno / Caja e insertar los 5 datos en PocketBase



window.cargarSesionCajaActiva = async function() {
    try {
        let usrReal = typeof usuarioActual !== 'undefined' ? usuarioActual : '';

        if (!usrReal) {
            window.sesionCajaActual = null;
            return;
        }

        const miNegocioId = (typeof pb !== 'undefined' && pb.authStore?.model?.negocio_id)
            ? pb.authStore.model.negocio_id
            : localStorage.getItem('pos_negocio_id_saas');

        // 1. Consultamos directo en PocketBase los turnos abiertos de ESTE cajero
        let misTurnosAbiertos = [];
        try {
            const usrEsc = String(usrReal).replace(/"/g, '\\"');
            let filtro = `estado = "abierta" && cajero = "${usrEsc}"`;
            if (miNegocioId) {
                filtro += ` && negocio_id = "${String(miNegocioId).replace(/"/g, '\\"')}"`;
            }

            misTurnosAbiertos = await pb.collection('cajas_sesiones').getFullList({
                filter: filtro,
                sort: '-updated,-created',
                requestKey: null
            });
        } catch (errPb) {
            console.warn("⚠️ Falló filtro directo en cajas_sesiones, intentando respaldo:", errPb);
            // Respaldo por si los campos en algunas filas están dentro de JSON o sin índice
            let records = await pb.collection('cajas_sesiones').getFullList({
                sort: '-created',
                requestKey: null
            });
            misTurnosAbiertos = records.filter(r => {
                const est = r.estado ?? r.data?.estado;
                const caj = r.cajero ?? r.data?.cajero;
                const neg = r.negocio_id ?? r.data?.negocio_id;
                const coincideNeg = !miNegocioId || !neg || neg === miNegocioId;
                return est === 'abierta' && caj === usrReal && coincideNeg;
            });
        }

        if (misTurnosAbiertos.length > 0) {
            const rawTurno = misTurnosAbiertos[0];
            // Aseguramos conservar siempre el ID real de PocketBase junto con sus acumulados
            const miTurnoPendiente = {
                ...(rawTurno.data || {}),
                ...rawTurno,
                id: rawTurno.id
            };

            let sesionLocal = localStorage.getItem("pos_sesion_activa");
            let yaEstabaEnEsteDispositivo = false;
            if (sesionLocal) {
                try {
                    let parseada = JSON.parse(sesionLocal);
                    yaEstabaEnEsteDispositivo = (parseada.id === miTurnoPendiente.id && parseada.cajero === usrReal);
                } catch (e) {}
            }

            const sucActualLimpia = (typeof sucursalActual !== 'undefined' ? sucursalActual : '').trim();
            const esMismaSucursal = !sucActualLimpia || !miTurnoPendiente.sucursal || miTurnoPendiente.sucursal === sucActualLimpia;

            if (yaEstabaEnEsteDispositivo || esMismaSucursal) {
                // Retoma automáticamente en el mismo equipo o en un equipo nuevo configurado en la misma sucursal
                window.sesionCajaActual = miTurnoPendiente;
                try { localStorage.setItem("pos_sesion_activa", JSON.stringify(miTurnoPendiente)); } catch (e) {}
            } else {
                // Equipo nuevo configurado en otra sucursal: pregunta si quiere traerse su turno abierto
                let continuar = confirm(
                    `👋 Hola ${usrReal},\n\n` +
                    `Tienes un turno abierto en la nube (Sucursal: "${miTurnoPendiente.sucursal}").\n\n` +
                    `¿Deseas CONTINUAR donde te quedaste en este dispositivo?`
                );

                if (continuar) {
                    window.sesionCajaActual = miTurnoPendiente;
                    // Alineamos la sucursal del dispositivo nuevo con la del turno rescatado
                    if (miTurnoPendiente.sucursal) {
                        if (typeof sucursalActual !== 'undefined') sucursalActual = miTurnoPendiente.sucursal;
                        window.sucursalActual = miTurnoPendiente.sucursal;
                        try {
                            localStorage.setItem('pos_sucursal_v1', miTurnoPendiente.sucursal);
                            localStorage.setItem('pos_sucursal_actual', miTurnoPendiente.sucursal);
                        } catch (e) {}
                    }
                    try { localStorage.setItem("pos_sesion_activa", JSON.stringify(miTurnoPendiente)); } catch (e) {}
                } else {
                    window.sesionCajaActual = null;
                    try { localStorage.removeItem("pos_sesion_activa"); } catch (e) {}
                }
            }
        } else {
            // Este cajero no tiene turno abierto en la nube
            window.sesionCajaActual = null;
            try { localStorage.removeItem("pos_sesion_activa"); } catch (e) {}
        }
    } catch (e) {
        console.error("❌ Error general al sincronizar turno (modo offline):", e);
        // Paracaídas offline: solo conserva la caja local si pertenece a este mismo cajero
        let usrReal = typeof usuarioActual !== 'undefined' ? usuarioActual : '';
        let sesionGuardada = localStorage.getItem("pos_sesion_activa");
        if (sesionGuardada) {
            try {
                let parseada = JSON.parse(sesionGuardada);
                if (parseada.cajero === usrReal && parseada.estado === 'abierta') {
                    window.sesionCajaActual = parseada;
                } else {
                    window.sesionCajaActual = null;
                }
            } catch (err) {
                window.sesionCajaActual = null;
            }
        }
    } finally {
        if (typeof window.actualizarIndicadorTurnoUI === 'function') {
            window.actualizarIndicadorTurnoUI();
        }
    }
};

// 2. Interfaz visual (Mantiene los datos mapeados desde la nube o variables)
window.actualizarIndicadorTurnoUI = function() {
    let estaAbierta = window.sesionCajaActual && window.sesionCajaActual.estado === 'abierta';
    
    let idsEstado = ['lbl_estado_turno', 'lbl_estado_turno_inv'];
    let idsInfo = ['lbl_info_turno', 'lbl_info_turno_inv'];
    let idsAbrir = ['btn_abrir_turno', 'btn_abrir_turno_inv'];
    let idsCerrar = ['btn_cerrar_turno', 'btn_cerrar_turno_inv'];

    // Actualizar texto y color
    idsEstado.forEach(id => {
        let el = document.getElementById(id);
        if (el) {
            el.innerText = estaAbierta ? "ABIERTO 🟢" : "CERRADO 🔴";
            el.style.color = estaAbierta ? "#28a745" : "#dc3545";
        }
    });

    // Actualizar datos del cajero y la hora
    idsInfo.forEach(id => {
        let el = document.getElementById(id);
        if (el) {
            if (estaAbierta) {
                let f = parseFloat(window.sesionCajaActual.monto_inicial) || 0;
                let cajero = window.sesionCajaActual.cajero || "Cajero";
                let fecha = window.sesionCajaActual.fecha_apertura || window.sesionCajaActual.created || "";
                el.innerText = `Cajero: ${cajero} | Apertura: ${fecha} | Fondo Inicial: $${f.toFixed(2)}`;
            } else {
                el.innerText = "No hay una caja abierta actualmente en esta sucursal.";
            }
        }
    });

    // Mostrar/Ocultar botones
    idsAbrir.forEach(id => {
        let el = document.getElementById(id);
        if (el) el.style.display = estaAbierta ? 'none' : 'flex';
    });

    idsCerrar.forEach(id => {
        let el = document.getElementById(id);
        if (el) el.style.display = estaAbierta ? 'flex' : 'none';
    });
};

// 3. Ejecución inicial conectada a la nube
if (document.readyState === 'complete' || document.readyState === 'interactive') {
    setTimeout(() => { window.cargarSesionCajaActiva(); }, 300);
} else {
    document.addEventListener("DOMContentLoaded", () => {
        setTimeout(() => { window.cargarSesionCajaActiva(); }, 300);
    });
}

window.actualizarAcumuladorSesion = async function(tipo, monto_operacion) {
    if (!window.sesionCajaActual || !window.sesionCajaActual.id) return;
    const usrActivo = typeof usuarioActual !== 'undefined' ? usuarioActual : '';
    if (!usrActivo || window.sesionCajaActual.cajero !== usrActivo || window.sesionCajaActual.estado !== 'abierta') {
        console.error("🚨 Bloqueado intento de acumular en caja ajena o cerrada:", {
            cajaDe: window.sesionCajaActual.cajero,
            usuarioActual: usrActivo
        });
        return;
    }
    let cant = parseFloat(monto_operacion) || 0;
    if (cant <= 0) return;

    // 1. Base local (Garantiza persistencia ante fallos de conexión)
    let s = window.sesionCajaActual;
    
    let vEfe = parseFloat(s.total_ventas_efectivo) || 0;
    let ing = parseFloat(s.total_ingresos) || 0;
    let gas = parseFloat(s.total_gastos) || 0;
    let comp = parseFloat(s.total_compras_efectivo) || 0;
    let fondo = parseFloat(s.monto_inicial) || 0;

    // 💳 Nuevos acumuladores digitales
    let vTar = parseFloat(s.total_tarjetas) || 0;
    let vTrans = parseFloat(s.total_transferencias) || 0;
    let vCred = parseFloat(s.total_creditos) || 0;

    let t = String(tipo).toLowerCase().trim();

    // 2. Operación matemática estricta (anulaciones PRIMERO para evitar falsos positivos)
    if (t.includes('anulacion_venta_efectivo') || t.includes('anulacion_efectivo')) {
        vEfe = Math.max(0, vEfe - cant);
    } else if (t.includes('venta_efectivo')) {
        vEfe += cant;
    } else if (t.includes('ingreso') || t.includes('entrada')) {
        ing += cant;
    } else if (t.includes('retiro') || t.includes('gasto')) {
        gas += cant;
    } else if (t.includes('compra_efectivo')) {
        comp += cant;
    }
    // Métodos digitales y sus anulaciones
    else if (t.includes('anulacion_tarjeta')) {
        vTar = Math.max(0, vTar - cant);
    } else if (t.includes('tarjeta')) {
        vTar += cant;
    } else if (t.includes('anulacion_transferencia')) {
        vTrans = Math.max(0, vTrans - cant);
    } else if (t.includes('transferencia')) {
        vTrans += cant;
    } else if (t.includes('anulacion_credito') || t.includes('anulacion_crédito')) {
        vCred = Math.max(0, vCred - cant);
    } else if (t.includes('credito') || t.includes('crédito')) {
        vCred += cant;
    }
    let esperado = parseFloat((fondo + vEfe + ing - gas - comp).toFixed(2));

    // 3. Guardado en memoria y localStorage
    s.total_ventas_efectivo = vEfe;
    s.total_ingresos = ing;
    s.total_gastos = gas;
    s.total_compras_efectivo = comp;
    s.efectivo_esperado = esperado;

    s.total_tarjetas = parseFloat(vTar.toFixed(2));
    s.total_transferencias = parseFloat(vTrans.toFixed(2));
    s.total_creditos = parseFloat(vCred.toFixed(2));
    
    window.sesionCajaActual = s;
    try { localStorage.setItem("pos_sesion_activa", JSON.stringify(s)); } catch(e){}

    // 4. Sincronización en PocketBase
    if (typeof pb !== 'undefined') {
        try {
            await pb.collection('cajas_sesiones').update(s.id, {
                total_ventas_efectivo: vEfe,
                total_ingresos: ing,
                total_gastos: gas,
                total_compras_efectivo: comp,
                efectivo_esperado: esperado,
                total_tarjetas: s.total_tarjetas,
                total_transferencias: s.total_transferencias,
                total_creditos: s.total_creditos
            }, { requestKey: null });
        } catch (e) {
            console.warn("Acumulador guardado localmente; sincronizará en la próxima operación.", e);
        }
    }
};
// 1. Declaración normal para que la Máquina Virtual interna la reconozca
function abrirMontoInicialCaja() {
    let fondoInicialStr = prompt("Ingrese el Monto Físico Inicial en Caja:");
    if (fondoInicialStr === null) return;
    
    let fondoInicial = parseFloat(fondoInicialStr);
    if (isNaN(fondoInicial) || fondoInicial < 0) {
        alert("⚠️ Monto inválido. Intente nuevamente.");
        return;
    }

    let sucursalOrigen = typeof sucursalActual !== 'undefined' ? sucursalActual : "Matriz";
    let cajeroOperando = typeof window.usuarioActivoGlobal !== 'undefined' ? window.usuarioActivoGlobal : "Desconocido";
    let now = new Date();

    let sesionLocal = {
        cajero: cajeroOperando,
        sucursal: sucursalOrigen,
        monto_inicial: fondoInicial, 
        estado: 'abierta',
        fecha_apertura: now.toISOString().replace('T', ' ')
    };

    window.sesionCajaActual = sesionLocal;
    try { localStorage.setItem("pos_sesion_caja", JSON.stringify(sesionLocal)); } catch(e){}

    if (typeof pb !== 'undefined') {
        let datosAEnviar = { ...sesionLocal };
        
        if (pb.authStore.isValid && pb.authStore.model && pb.authStore.model.negocio_id) {
            datosAEnviar.negocio_id = pb.authStore.model.negocio_id;
        }

        pb.collection("cajas_sesiones").create(datosAEnviar, { requestKey: null })
        .then(record => {
            window.sesionCajaActual = record;
            try { localStorage.setItem("pos_sesion_caja", JSON.stringify(window.sesionCajaActual)); } catch(e){}
            console.log("✅ Turno de caja abierto en la nube:", record.id);
            if (typeof actualizarIndicadorTurnoUI === 'function') actualizarIndicadorTurnoUI();
        })
        .catch(err => {
            console.error("❌ Error de PocketBase al abrir caja:", JSON.stringify(err.data, null, 2));
        });
    }

    if (typeof actualizarIndicadorTurnoUI === 'function') actualizarIndicadorTurnoUI();
    if (typeof actualizarMarcaDeAgua === 'function') actualizarMarcaDeAgua();
    alert(`✅ Caja Abierta con Fondo Inicial de: $${fondoInicial.toFixed(2)}`);
}

// 2. Anclaje forzado a Window para que el HTML y el navegador no la pierdan
window.abrirMontoInicialCaja = abrirMontoInicialCaja;

window.cerrarTurnoActual = async function() {
    if (!window.sesionCajaActual || window.sesionCajaActual.estado !== 'abierta') return alert("⚠️ No hay sesión abierta.");

    let sId = window.sesionCajaActual.id;
    let s = window.sesionCajaActual;

    if (typeof pb !== 'undefined' && sId) {
        try { 
            s = await pb.collection('cajas_sesiones').getOne(sId, { requestKey: null }); 
            window.sesionCajaActual = s;
        } catch(e) {}
    }

    let fondo = parseFloat(s.monto_inicial) || 0;
    let vEfe = parseFloat(s.total_ventas_efectivo) || 0;
    let ing = parseFloat(s.total_ingresos) || 0;
    let gas = parseFloat(s.total_gastos) || 0;
    let comp = parseFloat(s.total_compras_efectivo) || 0;

    let efEsperado = parseFloat((fondo + vEfe + ing - gas - comp).toFixed(2));
    window.efectivoEsperadoTemporal = efEsperado; 

    // =======================================================================
    // 🔍 2. EXTRACCIÓN VISUAL PARA AUDITORÍA (CORREGIDA)
    // =======================================================================
    let totalTar = 0, totalTrans = 0, totalCred = 0;
    let listaTar = [], listaTrans = [], listaCred = [];

    let idSesion = s.id;
    let sucTurno = s.sucursal;
    let fechaHoy = typeof getFechaLocal === 'function' ? getFechaLocal() : new Date().toISOString().split('T')[0];
    let tiempoApertura = new Date(s.fecha_apertura || s.created || Date.now()).getTime();

    // 🚀 EXTRACCIÓN SEGURA (Corregida para abrir JSON "data")
    let ventasParaAuditoria = [];
    if (typeof pb !== 'undefined') {
        try {
            let resNube = await pb.collection('ventas').getList(1, 150, { 
                sort: '-created', 
                requestKey: null 
            });
            
            let items = (resNube && Array.isArray(resNube.items)) ? resNube.items : [];
            ventasParaAuditoria = items.map(r => {
                // 🚀 AQUÍ ESTÁ EL ARREGLO: Extraer de 'data' o directo del registro
                let info = r.data ? (typeof r.data === 'string' ? JSON.parse(r.data) : r.data) : r;
                return info;
            }).filter(Boolean);
        } catch (e) {
            console.warn("Fallo lectura de nube. Usando memoria local.", e);
            ventasParaAuditoria = typeof ventas !== 'undefined' ? ventas : [];
        }
    } else {
        ventasParaAuditoria = typeof ventas !== 'undefined' ? ventas : [];
    }

    let ventasAnalizadas = 0;
    let ventasDeOtroCajero = 0;

    const perteneceAlTurno = (item) => {
        ventasAnalizadas++;
        let cajeroVenta = String(item.cajero || item.usuario || "Admin").toLowerCase().trim();
        let cajeroTurnoActual = String(s.cajero || "Admin").toLowerCase().trim();
        
        if (cajeroVenta !== cajeroTurnoActual) {
            ventasDeOtroCajero++;
            return false; 
        }

        if (item.id_sesion_caja) return item.id_sesion_caja === idSesion; 
        
        let esDeHoy = (item.fecha === fechaHoy && (item.sucursal || "Matriz") === sucTurno);
        if (!esDeHoy) return false;
        
        let timestampItem = 0;
        if (item.id && !isNaN(item.id)) timestampItem = Number(item.id);
        else if (item.id && typeof item.id === 'string' && item.id.includes('_')) timestampItem = Number(item.id.split('_')[0]);
        
        if (timestampItem > 0 && tiempoApertura > 0) {
            if (timestampItem < (tiempoApertura - 5000)) return false; 
        }
        return true;
    };

    if (Array.isArray(ventasParaAuditoria)) {
        ventasParaAuditoria.forEach(v => {
            if (!perteneceAlTurno(v) || v.anulada || v.cancelada) return;
            
            if (v.pagos && Array.isArray(v.pagos) && v.pagos.length > 0) {
                v.pagos.forEach(p => {
                    let m = String(p.metodo || "").toLowerCase();
                    let amt = parseFloat(p.montoAplicado) || parseFloat(p.montoEntregado) || 0; // 🚀 SOPORTE EXTRA
                    
                    if (m.includes("tarjeta")) { totalTar += amt; listaTar.push({ hora: v.hora, monto: amt, folio: v.id }); }
                    else if (m.includes("transferencia")) { totalTrans += amt; listaTrans.push({ hora: v.hora, monto: amt, folio: v.id }); }
                    else if (m.includes("crédito") || m.includes("credito")) { totalCred += amt; listaCred.push({ hora: v.hora, monto: amt, folio: v.id, cliente: v.nom }); }
                });
            } else {
                let m = String(v.metodo || "").toLowerCase();
                let total = parseFloat(v.total) || 0;
                
                if (m.includes("tarjeta")) { totalTar += total; listaTar.push({ hora: v.hora, monto: total, folio: v.id }); }
                else if (m.includes("transferencia")) { totalTrans += total; listaTrans.push({ hora: v.hora, monto: total, folio: v.id }); }
                else if (m.includes("crédito") || m.includes("credito")) { totalCred += total; listaCred.push({ hora: v.hora, monto: total, folio: v.id, cliente: v.nom }); }
            }
        });
    }

    // 🚀 CORRECCIÓN: AGREGAR ABONOS (MOVIMIENTOS) A LA AUDITORÍA DIGITAL
    if (Array.isArray(window.movimientos)) {
        window.movimientos.forEach(m => {
            // 1. Verificamos que el movimiento pertenezca a este turno
            if (!perteneceAlTurno(m)) return;
            
            // 2. Filtramos solo los que sean Ingresos y que en el motivo digan "abono"
            if (m.tipo === 'Ingreso' && String(m.motivo).toLowerCase().includes('abono')) {
                let amt = parseFloat(m.monto) || 0;
                let mot = String(m.motivo).toLowerCase();
                
                // Si el abono se pagó con tarjeta o transferencia, lo sumamos a su lista
                if (mot.includes("tarjeta")) { 
                    totalTar += amt; 
                    listaTar.push({ hora: m.hora || '', monto: amt, folio: "ABONO" }); 
                }
                else if (mot.includes("transferencia") || mot.includes("transf")) { 
                    totalTrans += amt; 
                    listaTrans.push({ hora: m.hora || '', monto: amt, folio: "ABONO" }); 
                }
            }
        });
    }
    if (ventasParaAuditoria.length > 0 && totalTar === 0 && totalTrans === 0 && totalCred === 0) {
        console.log(`Diagnóstico: Se descargaron ${ventasParaAuditoria.length} ventas de la nube. ${ventasDeOtroCajero} fueron ocultadas por pertenecer a otro cajero.`);
    }

    // =======================================================================
    // 📝 3. CONSTRUCCIÓN DEL TICKET DE ARQUEO
    // =======================================================================
    
    let detalleMatematico = `--- CORTE DE CAJA (EFECTIVO FÍSICO) ---\n\n`;
    detalleMatematico += `Fondo Inicial: $${fondo.toFixed(2)}\n`;
    detalleMatematico += `(+) Ventas en Efectivo: $${vEfe.toFixed(2)}\n`;
    detalleMatematico += `(+) Entradas Extras: $${ing.toFixed(2)}\n`;
    detalleMatematico += `(-) Retiros y Gastos: $${gas.toFixed(2)}\n`;
    detalleMatematico += `(-) Compras pagadas: $${comp.toFixed(2)}\n`;
    detalleMatematico += `--------------------------------\n`;
    detalleMatematico += `(=) ESPERADO EN CAJÓN: $${efEsperado.toFixed(2)}\n\n`;

    detalleMatematico += `--- AUDITORÍA DE PAGOS DIGITALES Y CRÉDITO ---\n`;
    
    if (totalTar > 0) {
        detalleMatematico += `\n💳 TARJETAS (Total: $${totalTar.toFixed(2)} | ${listaTar.length} cobros)\n`;
        listaTar.forEach(t => detalleMatematico += `   • $${t.monto.toFixed(2)} - Hora: ${t.hora} (Folio: ${t.folio})\n`);
    } else {
        detalleMatematico += `\n💳 TARJETAS: Sin movimientos\n`;
    }

    if (totalTrans > 0) {
        detalleMatematico += `\n📲 TRANSFERENCIAS (Total: $${totalTrans.toFixed(2)} | ${listaTrans.length} cobros)\n`;
        listaTrans.forEach(t => detalleMatematico += `   • $${t.monto.toFixed(2)} - Hora: ${t.hora} (Folio: ${t.folio})\n`);
    } else {
        detalleMatematico += `\n📲 TRANSFERENCIAS: Sin movimientos\n`;
    }

    if (totalCred > 0) {
        detalleMatematico += `\n📝 CRÉDITOS OTORGADOS (Total: $${totalCred.toFixed(2)} | ${listaCred.length} fiados)\n`;
        listaCred.forEach(t => detalleMatematico += `   • $${t.monto.toFixed(2)} - Hora: ${t.hora} (Cliente: ${t.cliente})\n`);
    } else {
        detalleMatematico += `\n📝 CRÉDITOS OTORGADOS: Sin movimientos\n`;
    }

    let divDetalle = document.getElementById('arqueo_detalle');
    if (divDetalle) {
        divDetalle.innerText = detalleMatematico;
        document.getElementById('arqueo_esperado_txt').innerText = efEsperado.toFixed(2);
        document.querySelectorAll('.arq-input').forEach(input => input.value = '');
        document.getElementById('arqueo_total_contado').innerText = "0.00";
        document.getElementById('modalArqueo').style.display = 'flex';
    }

    window.auditoriaTurnoTemporal = { tarjetas: totalTar, transferencias: totalTrans, creditos: totalCred, reporte_texto: detalleMatematico };
};
window.refrescarAuditoriaCaja = async function() {
    let btn = document.getElementById('btn_refresh_arqueo');
    let detalle = document.getElementById('arqueo_detalle');

    // 1. Cambiamos el botón a estado de carga
    if (btn) {
        btn.innerHTML = "⏳ Conectando a la nube...";
        btn.style.opacity = "0.7";
        btn.style.pointerEvents = "none"; // Evita doble clic
    }

    // 2. Limpiamos el texto para que el cajero VEA que está pasando algo
    if (detalle) {
        detalle.innerText = "⏳ Descargando tickets y transferencias desde PocketBase...\nPor favor espera un momento.";
    }

    // 3. Hacemos una pausa artificial de 800 milisegundos para que el ojo humano lo note
    await new Promise(resolve => setTimeout(resolve, 800));

    // 4. Volvemos a ejecutar la función maestra (Forzamos la lectura de la nube)
    await window.cerrarTurnoActual();

    // 5. Regresamos el botón a la normalidad
    if (btn) {
        btn.innerHTML = "🔄 Actualizar Auditoría desde la Nube";
        btn.style.opacity = "1";
        btn.style.pointerEvents = "auto";
    }
};
// 🧮 2. CALCULADORA EN TIEMPO REAL
window.sumarArqueo = function() {
    let b1000 = (parseInt(document.getElementById('arq_1000').value) || 0) * 1000;
    let b500 = (parseInt(document.getElementById('arq_500').value) || 0) * 500;
    let b200 = (parseInt(document.getElementById('arq_200').value) || 0) * 200;
    let b100 = (parseInt(document.getElementById('arq_100').value) || 0) * 100;
    let b50 = (parseInt(document.getElementById('arq_50').value) || 0) * 50;
    let b20 = (parseInt(document.getElementById('arq_20').value) || 0) * 20;
    
    let m20 = (parseInt(document.getElementById('arq_m20').value) || 0) * 20;
    let m10 = (parseInt(document.getElementById('arq_10').value) || 0) * 10;
    let m5 = (parseInt(document.getElementById('arq_5').value) || 0) * 5;
    let m2 = (parseInt(document.getElementById('arq_2').value) || 0) * 2;
    let m1 = (parseInt(document.getElementById('arq_1').value) || 0) * 1;
    let m05 = (parseInt(document.getElementById('arq_05').value) || 0) * 0.5;

    let extra = parseFloat(document.getElementById('arq_extra').value) || 0;

    let totalCalculado = b1000 + b500 + b200 + b100 + b50 + b20 + m20 + m10 + m5 + m2 + m1 + m05 + extra;
    document.getElementById('arqueo_total_contado').innerText = totalCalculado.toFixed(2);
};

window.confirmarCierreArqueo = async function() {
    // 1. Verificamos que realmente haya un turno abierto
    if (!window.sesionCajaActual || window.sesionCajaActual.estado !== 'abierta') {
        return alert("❌ No hay sesión abierta para cerrar.");
    }

    // 2. Extraemos los valores matemáticos del arqueo de efectivo
    let esperado = parseFloat(window.efectivoEsperadoTemporal) || 0;
    let contado = parseFloat(document.getElementById('arqueo_total_contado').innerText) || 0;
    let diferencia = parseFloat((contado - esperado).toFixed(2));

    // 3. Confirmación de seguridad
    let msj = `Resumen Final del Turno:\n\nEsperado en Sistema: $${esperado.toFixed(2)}\nFísico en Cajón: $${contado.toFixed(2)}\nDiferencia: $${diferencia.toFixed(2)}\n\n¿Estás seguro de finalizar y guardar este turno?`;
    if (!confirm(msj)) return;

    let fechaObj = new Date();
    let ahoraISO = fechaObj.toISOString();
    let fechaLocal = (typeof getFechaLocal === 'function') ? getFechaLocal() : fechaObj.toISOString().split('T')[0];
    let horaLocal = fechaObj.toLocaleTimeString();
    
    // Extraemos los datos digitales que preparamos en la pantalla anterior
    let auditoria = window.auditoriaTurnoTemporal || { tarjetas: 0, transferencias: 0, creditos: 0, reporte_texto: "" };

    // 👇 CREAMOS EL OBJETO PARA GUARDAR EN EL DISCO DURO LOCAL 👇
    let turnoCerrado = {
        id_sesion: window.sesionCajaActual.id || Date.now(),
        fecha_cierre: fechaLocal,
        hora_cierre: horaLocal,
        cajero: window.sesionCajaActual.cajero || (typeof usuarioActual !== 'undefined' ? usuarioActual : 'Cajero'),
        sucursal: window.sesionCajaActual.sucursal || (typeof sucursalActual !== 'undefined' ? sucursalActual : 'Matriz'),
        efectivo_esperado: esperado,
        efectivo_contado: contado,
        diferencia_caja: diferencia,
        detalle_operaciones: auditoria.reporte_texto
    };

    // 🌟 4. ACTUALIZAMOS POCKETBASE EN TIEMPO REAL ('cajas_sesiones')
    try {
        if (window.sesionCajaActual && window.sesionCajaActual.id && typeof pb !== 'undefined') {
            await pb.collection('cajas_sesiones').update(window.sesionCajaActual.id, {
                estado: 'cerrada',
                fecha_cierre: ahoraISO,
                efectivo_esperado: esperado,
                efectivo_contado: contado,
                diferencia_caja: diferencia,
                total_tarjetas: auditoria.tarjetas,
                total_transferencias: auditoria.transferencias,
                total_creditos: auditoria.creditos,
                reporte_detallado: auditoria.reporte_texto
            });
        }
    } catch (err) {
        console.error("Error al actualizar el cierre en PocketBase:", err);
    }

    // ✅ 4.5 GUARDAMOS EL TURNO EN INDEXEDDB (Para que no gaste caché y sea eterno)
    if (window.dbLocal && dbLocal.turnos) {
        dbLocal.turnos.put(turnoCerrado)
            .then(() => console.log("💾 Turno guardado localmente en IndexedDB."))
            .catch(err => console.error("Error al guardar turno en disco duro:", err));
    }

    // 5. CERRAR OFICIALMENTE LA SESIÓN EN MEMORIA Y DISCO LOCAL
    window.sesionCajaActual = null;
    window.efectivoEsperadoTemporal = 0;
    window.auditoriaTurnoTemporal = null;
    
    localStorage.removeItem("pos_sesion_activa");
    localStorage.removeItem("pos_sesion_caja");

    // 🧹 ESCOBA DIGITAL: Limpiamos la basura del turno cerrado de la memoria RAM
    window.movimientos = [];
    if (typeof ventas !== 'undefined') window.ventas = [];
    if (typeof compras !== 'undefined') window.compras = [];

    try {
        localStorage.removeItem("pos_movimientos_v1");
        localStorage.removeItem("pos_ventas_v1"); // Por si quedó algún rastro viejo
        localStorage.removeItem("pos_compras_v1");
    } catch(e) {
        console.warn("No se pudo limpiar la memoria local.");
    }

    // 6. ACTUALIZAR PANTALLA Y OCULTAR MODAL
    let modalArqueo = document.getElementById('modalArqueo');
    if (modalArqueo) modalArqueo.style.display = 'none';
    
    if (typeof window.actualizarIndicadorTurnoUI === 'function') window.actualizarIndicadorTurnoUI();
    if (typeof renderCorte === 'function') renderCorte();
    
    // Disparamos la actualización visual para ver el turno en la tabla de inmediato
    if (typeof window.renderHistorialTurnos === 'function') window.renderHistorialTurnos();

    alert("✅ Turno cerrado exitosamente. El reporte completo se ha guardado en la Nube y en tu Historial Local.");
};
// 🌟 VERIFICADOR AUTOMÁTICO DE TURNO AL ENTRAR AL SISTEMA
window.verificarOAbrirTurnoAlLogin = async function() {
    // 1. Primero sincronizamos con PocketBase para saber el estado real en la nube
    if (typeof window.cargarSesionCajaActiva === 'function') {
        await window.cargarSesionCajaActiva();
    }

    // 2. Si la sesión ya está abierta (en este o en otro dispositivo), solo actualizamos la UI y salimos
    if (window.sesionCajaActual && window.sesionCajaActual.estado === 'abierta') {
        if (typeof actualizarIndicadorTurnoUI === 'function') actualizarIndicadorTurnoUI();
        return;
    }

    // 3. Si la caja realmente está cerrada en la nube, mostramos la invitación para abrir turno
    setTimeout(() => {
        let sucLimpia = String(typeof sucursalActual !== 'undefined' ? sucursalActual : "Matriz").replace(/📍/g, '').trim();
        let confirmApertura = confirm(`🏪 ¡Bienvenido ${usuarioActual || ''}!\n\nLa caja registradora de la sucursal [ ${sucLimpia} ] se encuentra CERRADA.\n\n¿Deseas iniciar turno e ingresar el Fondo Inicial ahora mismo?`);
        
        if (confirmApertura) {
            if (typeof abrirMontoInicialCaja === 'function') {
                abrirMontoInicialCaja();
            }
        } else {
            alert("⚠️ Recuerda que para poder registrar ventas o cortes en este turno deberás iniciar la caja desde el panel superior.");
            if (typeof actualizarIndicadorTurnoUI === 'function') actualizarIndicadorTurnoUI();
        }
    }, 500);
};
// ====================================================================
// 📊 MÓDULO DE HISTORIAL Y ANÁLISIS DE TURNOS CERRADOS
// ====================================================================

window.renderHistorialTurnos = async function() {
    let tbody = document.getElementById('r_lista_turnos_cerrados');
    if (!tbody) return;
    
    // Mensaje de carga mientras lee el disco duro
    tbody.innerHTML = '<tr><td colspan="7" style="text-align:center; padding:15px; color:#0d6efd;">⏳ Cargando historial desde el disco duro...</td></tr>';
    
    // 1. Rescatamos los turnos viejos del LocalStorage
    let turnosViejos = [];
    try {
        turnosViejos = JSON.parse(localStorage.getItem('pos_turnos_v1')) || [];
    } catch(e) {}
    
    // 2. Extraemos los turnos nuevos del disco duro (IndexedDB)
    let turnosNuevos = [];
    if (window.dbLocal && dbLocal.turnos) {
        try { turnosNuevos = await dbLocal.turnos.toArray(); } catch(e) { console.warn("Error leyendo turnos DB", e); }
    }
    
    // 3. Juntamos todo sin duplicados
    let mapaTurnos = {};
    turnosViejos.forEach(t => mapaTurnos[t.id_sesion] = t);
    turnosNuevos.forEach(t => mapaTurnos[t.id_sesion] = t);
    
    // Ordenamos por ID de sesión (del más viejo al más nuevo)
    window.historialTurnos = Object.values(mapaTurnos).sort((a, b) => Number(a.id_sesion) - Number(b.id_sesion));
    
    tbody.innerHTML = '';
    
    if (window.historialTurnos.length === 0) {
        tbody.innerHTML = '<tr><td colspan="7" style="text-align:center; padding:15px; color:#999;">No hay turnos cerrados registrados todavía.</td></tr>';
        return;
    }
    
    // Invertimos la lista para mostrar el turno más reciente hasta arriba
    let turnosInvertidos = [...window.historialTurnos].reverse();
    
    turnosInvertidos.forEach((t, i) => {
        let dif = parseFloat(t.diferencia_caja) || 0;
        let colorDiferencia = dif === 0 ? '#28a745' : (dif < 0 ? '#dc3545' : '#fd7e14');
        let txtDiferencia = dif === 0 ? 'Exacto ✅' : (dif < 0 ? `-$${Math.abs(dif).toFixed(2)} ❌` : `+$${dif.toFixed(2)} ⚠️`);
        
        // El índice real nos sirve para saber cuál abrir en la ventana
        let realIndex = window.historialTurnos.length - 1 - i; 
        
        let tr = document.createElement('tr');
        tr.innerHTML = `
            <td>${t.fecha_cierre} <small style="color:#666">(${t.hora_cierre})</small></td>
            <td><b>${t.cajero}</b></td>
            <td>${t.sucursal}</td>
            <td style="text-align:right;">$${parseFloat(t.efectivo_esperado).toFixed(2)}</td>
            <td style="text-align:right;"><b>$${parseFloat(t.efectivo_contado).toFixed(2)}</b></td>
            <td style="color:${colorDiferencia}; font-weight:bold; text-align:right;">${txtDiferencia}</td>
            <td style="text-align:center;">
                <button onclick="verDetalleTurnoHistorial(${realIndex})" style="background:#6f42c1; color:white; border:none; padding:6px 12px; border-radius:4px; cursor:pointer; font-size:11px; font-weight:bold;">🔍 VER</button>
            </td>
        `;
        tbody.appendChild(tr);
    });
};
window.verDetalleTurnoHistorial = function(index) {
    let t = window.historialTurnos[index];
    if (!t) return;
    
    let contenido = `==== REPORTE DE CIERRE ====\n`;
    contenido += `ID Sesión: ${t.id_sesion}\n`;
    contenido += `Fecha: ${t.fecha_cierre} a las ${t.hora_cierre}\n`;
    contenido += `Cajero: ${t.cajero}\n`;
    contenido += `Sucursal: ${t.sucursal}\n`;
    contenido += `===========================\n\n`;
    
    contenido += `EFECTIVO ESPERADO: $${parseFloat(t.efectivo_esperado).toFixed(2)}\n`;
    contenido += `EFECTIVO CONTADO:  $${parseFloat(t.efectivo_contado).toFixed(2)}\n`;
    
    let dif = parseFloat(t.diferencia_caja);
    if (dif === 0) contenido += `ESTADO DEL CUADRE: EXACTO ✅\n\n`;
    else if (dif < 0) contenido += `FALTANTE EN CAJA: -$${Math.abs(dif).toFixed(2)} ❌\n\n`;
    else contenido += `SOBRANTE EN CAJA: +$${dif.toFixed(2)} ⚠️\n\n`;
    
    // Inyectamos el chisme completo de ventas y gastos guardado
    contenido += t.detalle_operaciones || "(Sin detalles guardados en esta versión)";
    
    document.getElementById('print_detalle_turno').innerText = contenido;
    document.getElementById('modalDetalleTurno').style.display = 'flex';
};


// ====================================================================
// ⌨️ NAVEGACIÓN RÁPIDA CON 'ENTER' EN LA CALCULADORA DE ARQUEO
// ====================================================================
document.addEventListener('DOMContentLoaded', () => {
    // Seleccionamos todos los cuadritos del arqueo basándonos en su clase
    let inputsArqueo = document.querySelectorAll('.arq-input');
    
    inputsArqueo.forEach((input, index) => {
        input.addEventListener('keydown', function(event) {
            if (event.key === 'Enter') {
                event.preventDefault(); // Evitamos que la página intente hacer cosas raras
                
                // Buscamos el siguiente cuadrito en la fila
                let siguienteInput = inputsArqueo[index + 1];
                if (siguienteInput) {
                    siguienteInput.focus();
                    siguienteInput.select(); // Resalta el número para que sea fácil sobreescribirlo
                }
            }
        });
    });
});

// ====================================================================
// 💸 MÓDULO DE RECEPCIÓN Y DEVOLUCIÓN DE TRANSFERENCIAS (BLINDADO)
// ====================================================================

window.transferenciaPendienteActual = null;
window.transferenciaDevueltaActual = null;
window.transferenciasVistas = window.transferenciasVistas || new Set();

// ====================================================================
// 🛑 RADAR DE TRANSFERENCIAS CON FRENO CONTROLADO (ANTI-SPAM)
// ====================================================================
// ====================================================================
// 🛑 RADAR DE TRANSFERENCIAS (SaaS FORMAT)
// ====================================================================
window.iniciarRadarTransferencias = function() {
    if (window.timerRadarTransf) clearTimeout(window.timerRadarTransf);

    async function cicloRadar() {
        if (typeof pb === 'undefined' || !pb.authStore.isValid) {
            window.timerRadarTransf = setTimeout(cicloRadar, 10000);
            return;
        }

        try {
            let miNegocioId = pb.authStore.model.negocio_id;
            let miNombre = typeof usuarioActual !== 'undefined' ? usuarioActual : 'Admin';
            
            // 🚀 BÚSQUEDA ADAPTADA A SAAS: Solo buscamos por negocio_id (que sí es columna)
            let res = await pb.collection('transferencias').getList(1, 100, {
                filter: `negocio_id="${miNegocioId}"`,
                sort: '-created',
                requestKey: null
            });

            if (res.items && res.items.length > 0) {
                // Filtramos localmente cuáles transferencias van para este cajero y siguen pendientes
                let transferenciasMias = res.items.filter(item => {
                    let transData = item.data || item;
                    return transData.receptor === miNombre && transData.estado === 'pendiente';
                });

                if (transferenciasMias.length > 0 && typeof procesarTransferenciasPendientes === 'function') {
                    procesarTransferenciasPendientes(transferenciasMias);
                }
            }
            
            window.timerRadarTransf = setTimeout(cicloRadar, 8000);

        } catch (err) {
            console.warn("Aviso Radar Transferencias:", err);
            window.timerRadarTransf = setTimeout(cicloRadar, 15000);
        }
    }

    cicloRadar();
};

// ⚡ ARRANQUE AUTOMÁTICO LIMPIO (Una sola vez)
setTimeout(() => { 
    if (typeof iniciarRadarTransferencias === 'function') {
        iniciarRadarTransferencias(); 
    }
}, 3000);
// ==========================================
// 2. ACEPTAR Y GUARDAR DIRECTO A LA CAJA
// ==========================================
window.aceptarTransferencia = async function() {
    let t = window.transferenciaPendienteActual;
    if (!t) return;

    let monto = parseFloat(t.monto) || 0;
    let idSesionTurno = (window.sesionCajaActual ? window.sesionCajaActual.id : null);
    let hoy = typeof getFechaLocal === 'function' ? getFechaLocal() : new Date().toISOString().split('T')[0];
    let hora = new Date().toLocaleTimeString();
    let sucMov = String(typeof sucursalActual !== 'undefined' ? sucursalActual : 'Matriz').replace(/📍/g, '').trim();
    let miNombre = typeof usuarioActual !== 'undefined' ? usuarioActual : 'Admin';
    let idRegistroPB = t.id_pb || t.id; 

    let idMov = Date.now();
    let nuevoMov = {
        id: idMov, 
        id_sesion_caja: idSesionTurno, 
        fecha: hoy, 
        hora: hora, 
        cajero: miNombre, 
        sucursal: sucMov, 
        tipo: "Ingreso", 
        monto: monto,
        motivo: `📥 TRASPASO RECIBIDO: de ${t.emisor}`
    };

    window.movimientos = window.movimientos || [];
    window.movimientos.push(nuevoMov);
    try { localStorage.setItem("pos_movimientos_v1", JSON.stringify(window.movimientos)); } catch (e) {}

    // Inyección en el acumulador de caja (Entradas Extras)
    if (typeof window.actualizarAcumuladorSesion === 'function') {
        window.actualizarAcumuladorSesion('ingreso', monto);
    }

    // Subida del movimiento a PocketBase
    if (typeof pb !== 'undefined') {
        (async () => {
            try {
                await pb.collection('movimientos').create({ doc_id: String(idMov), data: nuevoMov }, { requestKey: null });
            } catch (e) {
                console.warn("Error guardando movimiento de traspaso en PB:", e);
            }
        })();
    } else if (typeof db !== 'undefined' && db.collection) {
        db.collection("movimientos").doc(String(idMov)).set(nuevoMov).catch(e => {});
    }

    try {
        // Actualizar estado de la transferencia en PocketBase
        let urlPB = `https://onyx-badger.pikapod.net/api/collections/transferencias/records/${idRegistroPB}`;
        let resGet = await fetch(urlPB, { cache: 'no-store' });
        
        if (resGet.ok) {
            let registroDb = await resGet.json();
            let datosJson = registroDb.data || {}; 
            datosJson.estado = "aceptada"; 
            
            await fetch(urlPB, {
                method: "PATCH",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ data: datosJson }) 
            });
        }

        if (window.transferenciasVistas) {
            window.transferenciasVistas.add(idRegistroPB + "_aceptada");
            window.transferenciasVistas.add(idRegistroPB + "_pendiente"); 
        }
    } catch (e) {
        console.error("Error al comunicarse con PocketBase:", e);
    }

    let modal = document.getElementById('modalNotificacionTransferencia');
    if (modal) modal.style.display = 'none';
    window.transferenciaPendienteActual = null;
    
    if (typeof renderCorte === 'function') renderCorte();

    if (typeof mostrarAvisoRapido === 'function') {
        mostrarAvisoRapido(`✅ Traspaso aceptado.\n+$${monto.toFixed(2)} a tu caja.`);
    }
};


// 🌟 INICIALIZADOR: Ponemos a funcionar el radar de 2 antenas
setTimeout(() => {
    if(typeof iniciarRadarTransferencias === 'function') iniciarRadarTransferencias();
}, 3000);
// 🧠 Memoria a corto plazo para que tu compu no repita avisos
window.transferenciasProcesadas = window.transferenciasProcesadas || new Set();

window.mostrarNotificacionFlotante = function(idRecord, datosModal, tipo) {
    // 🛡️ ESCUDO 1: Si la transferencia ya fue aceptada o rechazada en la base de datos, ignorar.
    if (datosModal && datosModal.estado && datosModal.estado !== 'pendiente') {
        return;
    }

    // 🛡️ ESCUDO 2: Si ya le dimos clic en esta misma sesión, ignorar.
    if (window.transferenciasProcesadas.has(idRecord)) {
        return;
    }

    // 🧹 1. Eliminar cualquier otra burbuja que ya esté en pantalla
    let burbujasPrevias = document.querySelectorAll('.burbuja-notif-pos');
    burbujasPrevias.forEach(b => b.remove());

    // 2. Crear la nueva burbuja
    let toast = document.createElement('div');
    toast.className = 'burbuja-notif-pos';
    toast.id = 'toast_' + idRecord;
    
    // Estilos de la burbuja
    toast.style.position = 'fixed';
    toast.style.bottom = '25px';
    toast.style.right = '25px';
    toast.style.backgroundColor = tipo === 'recibir' ? '#28a745' : '#dc3545';
    toast.style.color = '#fff';
    toast.style.padding = '15px 20px';
    toast.style.borderRadius = '10px';
    toast.style.boxShadow = '0px 6px 15px rgba(0,0,0,0.4)';
    toast.style.zIndex = '999999';
    toast.style.cursor = 'pointer';
    toast.style.display = 'flex';
    toast.style.flexDirection = 'column';
    toast.style.gap = '6px';
    toast.style.fontFamily = 'Arial, sans-serif';

    let titulo = tipo === 'recibir' ? '📥 ¡Nueva Transferencia!' : '↩️ Dinero Devuelto';
    let msj = tipo === 'recibir' 
        ? `<b>${datosModal.emisor}</b> te envió <b>$${parseFloat(datosModal.monto).toFixed(2)}</b>`
        : `<b>${datosModal.emisor}</b> rechazó el dinero.`;

    toast.innerHTML = `
        <span style="font-size: 16px; font-weight: bold;">${titulo}</span>
        <span style="font-size: 14px;">${msj}</span>
        <span style="font-size: 12px; text-decoration: underline; margin-top: 4px;">Clic aquí para revisar</span>
    `;

    // Acción al darle clic a la burbujita
    toast.onclick = function() {
        toast.remove(); 
        
        // 🛡️ Agregamos el ID a la memoria para no volver a mostrarlo
        window.transferenciasProcesadas.add(idRecord);

        if (tipo === 'recibir' && typeof abrirModalTransferencia === 'function') {
            abrirModalTransferencia(idRecord, datosModal); 
        } else if (tipo === 'devolucion' && typeof abrirModalDevolucion === 'function') {
            abrirModalDevolucion(idRecord, datosModal);
        }
    };

    document.body.appendChild(toast);
};
// ====================================================================
// 📥 MODAL: RECIBIR TRANSFERENCIA (Solo Aceptar)
// ====================================================================
window.abrirModalTransferencia = function(idRecord, datosModal) {
    // 1. Crear el fondo oscuro del modal
    let modalBg = document.createElement('div');
    modalBg.style.position = 'fixed';
    modalBg.style.top = '0';
    modalBg.style.left = '0';
    modalBg.style.width = '100vw';
    modalBg.style.height = '100vh';
    modalBg.style.backgroundColor = 'rgba(0,0,0,0.7)';
    modalBg.style.zIndex = '9999999';
    modalBg.style.display = 'flex';
    modalBg.style.justifyContent = 'center';
    modalBg.style.alignItems = 'center';
    modalBg.id = 'modal_trans_' + idRecord;

    let montoF = parseFloat(datosModal.monto).toFixed(2);
    
    // 2. Crear la caja del modal
    let modalBox = document.createElement('div');
    modalBox.style.backgroundColor = '#fff';
    modalBox.style.padding = '30px';
    modalBox.style.borderRadius = '12px';
    modalBox.style.width = '320px';
    modalBox.style.textAlign = 'center';
    modalBox.style.boxShadow = '0px 10px 30px rgba(0,0,0,0.5)';
    modalBox.style.fontFamily = 'Arial, sans-serif';

    modalBox.innerHTML = `
        <h2 style="margin-top:0; color:#333;">📥 Traspaso Entrante</h2>
        <p style="font-size:16px; color:#555;"><b>${datosModal.emisor}</b> te envió:</p>
        <h1 style="color:#28a745; font-size:42px; margin:15px 0;">$${montoF}</h1>
        <p style="font-size:14px; color:#777; margin-bottom:25px;">Registra el dinero en tu caja:</p>
        
        <button id="btn_aceptar_${idRecord}" style="width:100%; padding:14px; background:#28a745; color:white; border:none; border-radius:6px; cursor:pointer; font-weight:bold; font-size:16px;">✅ Aceptar Traspaso</button>
    `;

    modalBg.appendChild(modalBox);
    document.body.appendChild(modalBg);

    // ✅ Lógica de ACEPTAR ÚNICA (Corregida y Blindada para la nube)
    document.getElementById(`btn_aceptar_${idRecord}`).onclick = async function() {
        let miNombre = typeof usuarioActual !== 'undefined' ? usuarioActual : 'Cajero';
        let sucMov = typeof sucursalActual !== 'undefined' ? sucursalActual : 'Matriz';
        let hoy = typeof getFechaLocal === 'function' ? getFechaLocal() : new Date().toISOString().split('T')[0];
        let hora = new Date().toLocaleTimeString();
        let idSesionTurno = (window.sesionCajaActual ? window.sesionCajaActual.id : null);
        let idMovimiento = Date.now() + Math.floor(Math.random() * 1000);

        let nuevoIngreso = {
            id: idMovimiento, doc_id: String(idMovimiento), id_sesion_caja: idSesionTurno,
            fecha: hoy, hora: hora, cajero: miNombre, sucursal: sucMov, 
            tipo: 'Ingreso', monto: parseFloat(datosModal.monto), 
            motivo: `🔄 TRASPASO RECIBIDO: de ${datosModal.emisor}`
        };

        window.movimientos = window.movimientos || [];
        window.movimientos.push(nuevoIngreso);
        
        if (typeof window.actualizarAcumuladorSesion === 'function') {
            window.actualizarAcumuladorSesion('ingreso', parseFloat(datosModal.monto));
        }

        if (typeof pb !== 'undefined') {
            try {
                // 1. Guardamos el ingreso en la nube
                await pb.collection("movimientos").create({ doc_id: String(idMovimiento), data: nuevoIngreso }, { requestKey: null });
                
                // 2. Buscamos la transferencia real en la nube (funciona sea con número o letras)
                let registroNube;
                try {
                    registroNube = await pb.collection('transferencias').getOne(idRecord);
                } catch(e) {
                    registroNube = await pb.collection('transferencias').getFirstListItem(`doc_id="${idRecord}"`);
                }

                // 3. Actualizamos tanto la columna principal como el objeto "data"
                let datosActualizados = registroNube.data || {};
                datosActualizados.estado = 'aceptada';

                await pb.collection('transferencias').update(registroNube.id, { 
                    estado: 'aceptada',
                    data: datosActualizados
                }, { requestKey: null });
                
                if(typeof mostrarAvisoRapido === 'function') mostrarAvisoRapido(`✅ Traspaso exitoso.\nSumaste $${montoF} a tu caja.`);
            } catch(e) { 
                console.error("Error al actualizar la transferencia en la nube:", e); 
            }
        }
        
        try { localStorage.setItem("pos_movimientos_v1", JSON.stringify(window.movimientos)); } catch (e) {}
        if (typeof renderCorte === 'function') renderCorte();
        
        modalBg.remove();
    };
};
// Variable global para controlar el tiempo sin volver loca a la memoria
window.intervaloPromosVentas = null;

window.actualizarTickerPromos = function() {
    let tickerContainer = document.getElementById('contenedor_ticker');
    let tickerTexto = document.getElementById('texto_ticker_promos');
    if (!tickerContainer || !tickerTexto) return;

   // 🛑 DESTRUIMOS EL CSS VIEJO Y LO FORZAMOS AL CENTRO
    tickerTexto.style.cssText = "animation: none !important; transition: none !important; transform: none !important; position: static !important; display: block !important; width: 100% !important; text-align: center !important; white-space: normal !important; margin: 0 !important; padding: 5px !important;";

    let hoy = (typeof getFechaLocal === 'function') ? getFechaLocal() : new Date().toISOString().split('T')[0];
    
    let activas = [];
    if (typeof promociones !== 'undefined' && Array.isArray(promociones)) {
        activas = promociones.filter(p => {
            if (!p) return false;
            let matchSuc = (p.sucursal === 'Todas' || p.sucursal === sucursalActual || (!p.sucursal && sucursalActual === 'Matriz'));
            let matchIni = (!p.fecha_ini || p.fecha_ini === '' || p.fecha_ini <= hoy);
            let matchFin = (!p.fecha_fin || p.fecha_fin === '' || p.fecha_fin >= hoy);
            let matchLim = (!p.limite || p.limite === 0 || (p.usadas || 0) < p.limite);
            return matchSuc && matchIni && matchFin && matchLim;
        });
    }

    tickerContainer.style.setProperty('display', 'block', 'important');

    // Limpiamos el reloj anterior para que no se encimen
    if (window.intervaloPromosVentas) {
        clearInterval(window.intervaloPromosVentas);
    }

    // SI NO HAY PROMOCIONES
    if (activas.length === 0) {
        tickerTexto.innerHTML = `<span style="font-weight: normal;">🌟 ¡BIENVENIDO AL SISTEMA! 🌟</span>`;
        return;
    }

    // ARMAMOS LA LISTA DE MENSAJES
    let mensajes = activas.map(p => {
        let nombreProd = (typeof inv !== 'undefined' && inv[p.cod]) ? inv[p.cod].nom : 'Oferta Especial';
        let descuento = p.tipo === 'nxm' ? `LLEVA ${p.n} PAGA ${p.m}` : `-${p.desc}% OFF`;
        return `<span style="font-weight: bold; font-size: 14px;">🏷️ <span style="color:#ffc107;">${nombreProd.toUpperCase()}</span>: ${descuento}</span>`;
    });

    // 🚀 SISTEMA DE CARRUSEL LIGERO (Cero lag)
    let indicePromo = 0;
    
    // Mostramos la primera de inmediato
    tickerTexto.innerHTML = mensajes[indicePromo];

    // Cambiamos el texto cada 4 segundos
    window.intervaloPromosVentas = setInterval(() => {
        indicePromo++;
        if (indicePromo >= mensajes.length) {
            indicePromo = 0; // Volver a empezar
        }
        tickerTexto.innerHTML = mensajes[indicePromo];
    }, 4000); 
};

// Auto-arranque
setTimeout(() => {
    if (typeof actualizarTickerPromos === 'function') actualizarTickerPromos();
}, 2000);

// Auto-arranque de la barra a los 2 segundos de abrir el sistema
setTimeout(() => {
    if (typeof actualizarTickerPromos === 'function') actualizarTickerPromos();
}, 2000);
// 📱 PARCHE PARA CELULARES: Detectar cuando la pantalla se vuelve a encender o se regresa al navegador
// 📱 ESCUDO ÚNICO AL VOLVER A LA PESTAÑA / DESPERTAR DISPOSITIVO
let tiempoUltimaVezActivo = Date.now();

document.addEventListener("visibilitychange", function() {
    if (document.visibilityState === 'hidden') {
        tiempoUltimaVezActivo = Date.now();
        return;
    }

    if (document.visibilityState === 'visible') {
        const tiempoDormido = Date.now() - tiempoUltimaVezActivo;
        tiempoUltimaVezActivo = Date.now();

        const carritoVacio = (typeof carV === 'undefined' || !Array.isArray(carV) || carV.length === 0);
        if (tiempoDormido > 300000 && navigator.onLine && carritoVacio && !window.ventaEnProceso) {
            console.log("📱 Despertando tras inactividad larga. Recargando sistema...");
            window.location.reload();
            return;
        }

        console.log("📱 Dispositivo activo. Actualizando radar y sincronizando pendientes...");
        if (typeof iniciarRadarVentasVeloz === 'function') {
            iniciarRadarVentasVeloz();
        }
        if (navigator.onLine && typeof sincronizadorFantasma === 'function') {
            sincronizadorFantasma();
        }
    }
});


function aplicarDescuentoMasivo() {
    let porcentaje = document.getElementById('desc_masivo').value;
    
    if (porcentaje === "" || parseFloat(porcentaje) < 0) {
        return alert("❌ Ingresa un porcentaje válido (Ej. 10).");
    }

    // 🎯 SELECTOR INTELIGENTE: Busca todos los inputs dentro de la 4ta columna de la lista de compras
    let inputsDescuento = document.querySelectorAll('#c_lista_tab tr td:nth-child(4) input');
    
    if (inputsDescuento.length === 0) {
        return alert("⚠️ No hay productos en la lista de compras todavía.");
    }

    inputsDescuento.forEach(input => {
        // Asignamos el nuevo porcentaje
        input.value = porcentaje;
        
        // 🔄 Disparamos los eventos 'input' y 'change' para simular que lo escribiste a mano
        // Esto obligará a tu sistema a recalcular el Costo Real, Subtotal y el Total General automáticamente
        input.dispatchEvent(new Event('input', { bubbles: true }));
        input.dispatchEvent(new Event('change', { bubbles: true }));
        input.dispatchEvent(new Event('keyup', { bubbles: true }));
    });
    
  // Limpiamos las casillas después de aplicar
document.getElementById('desc_masivo').value = "";
document.getElementById('desc_masivo_dinero').value = ""; // Agrega esta línea nueva
}// =====================================================
// 👻 EL SINCRONIZADOR FANTASMA (OFFLINE-FIRST) - BLINDADO 🚀
// =====================================================
window.sincronizadorFantasma = async function() {
    if (window.sincronizandoEnProceso) return;
    if (!navigator.onLine || typeof pb === 'undefined') return;
    if (!window.dbLocal) return;

    const negocioId = (pb?.authStore?.model?.negocio_id)
        || localStorage.getItem('pos_negocio_id_saas')
        || localStorage.getItem('pos_negocio_id');
    if (!negocioId) return;

    window.sincronizandoEnProceso = true;
    const esperar = (ms) => new Promise(resolve => setTimeout(resolve, ms));

    try {
        // ==========================================
        // 👻 FASE 1 (PRIORITARIA): KÁRDEX OFFLINE
        // ==========================================
        if (window.dbLocal.kardex) {
            let limiteAyer = Date.now() - (24 * 60 * 60 * 1000);
            let todosKardex = await dbLocal.kardex.toArray();
            let pendientesKardex = todosKardex.filter(k => {
                if (k.sync_pendiente === true) return true;
                let ms = typeof k.id === 'number' ? k.id : parseInt(String(k.doc_id || k.id).substring(0, 13), 10);
                return ms && ms > limiteAyer && k.sync_pendiente !== false;
            });

            if (pendientesKardex.length > 0) {
                let rescatadosKardex = 0;
                for (let k of pendientesKardex.slice(0, 20)) {
                    let idKardex = String(k.doc_id || k.id).trim();
                    let idKEsc = idKardex.replace(/"/g, '\\"');
                    try {
                        let existe = await pb.collection('kardex').getList(1, 1, {
                            filter: `negocio_id = "${negocioId}" && doc_id = "${idKEsc}"`,
                            requestKey: null
                        });

                        if (!existe.items || existe.items.length === 0) {
                            let { sync_pendiente, _ts, _txt, _suc, ...kLimpio } = k;
                            await pb.collection('kardex').create({
                                negocio_id: negocioId,
                                doc_id: idKardex,
                                stock_antes: Number(k.stock_antes) || 0,
                                stock_despues: Number(k.stock_despues) || 0,
                                data: kLimpio
                            }, { requestKey: null });
                            rescatadosKardex++;
                        }

                        k.sync_pendiente = false;
                        await dbLocal.kardex.put(k);
                        await esperar(120);
                    } catch (err) {
                        if (err?.data?.doc_id?.code === 'validation_not_unique') {
                            k.sync_pendiente = false;
                            await dbLocal.kardex.put(k);
                        } else {
                            break;
                        }
                    }
                }
                if (rescatadosKardex > 0) {
                    console.log(`👻 Sincronizador Fantasma (Kárdex): ${rescatadosKardex} movimiento(s) subidos.`);
                }
            }
        }

        // ==========================================
        // 👻 FASE 2: STOCK / INVENTARIO MODIFICADO OFFLINE
        // ==========================================
        if (window.dbLocal.productos && !window.ventaEnProceso) {
            const ahoraSync = Date.now();
            const limiteInv = ahoraSync - (24 * 60 * 60 * 1000);
            // Esperamos al menos 25s desde updatedAt para NO chocar con confirmarVenta en segundo plano
            const margenSeguridadMs = 25000;
            const sucLocal = (typeof sucursalActual !== 'undefined' && sucursalActual)
                ? sucursalActual
                : (localStorage.getItem('pos_sucursal_v1') || localStorage.getItem('pos_sucursal_actual') || '');

            let prodsPendientes = await dbLocal.productos
                .filter(p => {
                    if (p.sync_pendiente !== true) return false;
                    const ts = Number(p.updatedAt) || 0;
                    return ts > limiteInv && (ahoraSync - ts) > margenSeguridadMs;
                })
                .toArray();

            for (let prod of prodsPendientes.slice(0, 15)) {
                try {
                    let codStr = String(prod.cod || prod.id).trim();
                    let codEsc = codStr.replace(/"/g, '\\"');

                    // Re-verificamos en disco por si confirmarVenta ya lo marcó en false mientras iterábamos
                    let prodFresco = await dbLocal.productos.get(prod.cod || prod.id).catch(() => prod);
                    if (!prodFresco || prodFresco.sync_pendiente !== true) continue;

                    // Buscamos primero la versión actual de la nube para NO pisar el stock de otras sucursales
                    let pNube = null;
                    if (prodFresco.pb_id && prodFresco.pb_id.length === 15) {
                        pNube = await pb.collection('inventario').getOne(prodFresco.pb_id, { requestKey: null }).catch(() => null);
                    }
                    if (!pNube) {
                        let ex = await pb.collection('inventario').getList(1, 1, {
                            filter: `negocio_id = "${negocioId}" && doc_id = "${codEsc}"`,
                            requestKey: null
                        });
                        if (ex.items?.length > 0) pNube = ex.items[0];
                    }

                    let { pb_id, sync_pendiente, ...restoLocal } = prodFresco;
                    let dataParaSubir;

                    if (pNube && pNube.data) {
                        // Conservamos los stocks de las demás sucursales que están en la nube
                        let stockFusionado = { ...(pNube.data.stock || {}) };
                        if (sucLocal && restoLocal.stock && restoLocal.stock[sucLocal] !== undefined) {
                            stockFusionado[sucLocal] = restoLocal.stock[sucLocal];
                        } else if (!sucLocal && restoLocal.stock) {
                            stockFusionado = { ...stockFusionado, ...restoLocal.stock };
                        }
                        dataParaSubir = {
                            ...pNube.data,
                            ...restoLocal,
                            stock: stockFusionado
                        };
                    } else {
                        dataParaSubir = restoLocal;
                    }

                    let dataLimpia = typeof limpiarProductoParaNube === 'function'
                        ? limpiarProductoParaNube(dataParaSubir)
                        : dataParaSubir;
                    let payload = { negocio_id: negocioId, doc_id: codStr, data: dataLimpia };

                    if (pNube) {
                        await pb.collection('inventario').update(pNube.id, payload, { requestKey: null });
                        prodFresco.pb_id = pNube.id;
                    } else {
                        let creado = await pb.collection('inventario').create(payload, { requestKey: null });
                        prodFresco.pb_id = creado.id;
                    }

                    prodFresco.sync_pendiente = false;
                    if (window.inv && window.inv[codStr]) {
                        window.inv[codStr].sync_pendiente = false;
                        window.inv[codStr].pb_id = prodFresco.pb_id;
                        if (dataParaSubir.stock) window.inv[codStr].stock = dataParaSubir.stock;
                    }
                    await dbLocal.productos.put(prodFresco);
                    await esperar(120);
                } catch (_) {
                    break;
                }
            }
        }

        // ==========================================
        // 👻 FASE 3: VENTAS Y DEVOLUCIONES (MÁS RECIENTES PRIMERO)
        // ==========================================
        if (window.dbLocal.ventas) {
            let pendientesVentas = await dbLocal.ventas.filter(v => v.sync_pendiente === true).toArray();
            pendientesVentas.sort((a, b) => {
                const tsA = Number(a.updatedAt) || parseInt(String(a.id).split('_')[0], 10) || 0;
                const tsB = Number(b.updatedAt) || parseInt(String(b.id).split('_')[0], 10) || 0;
                return tsB - tsA;
            });

            if (pendientesVentas.length > 0) {
                for (let venta of pendientesVentas.slice(0, 15)) {
                    try {
                        let idLimpio = String(venta.doc_id || venta.id).trim();
                        let { sync_pendiente, pb_record_id, ...ventaLimpia } = venta;
                        let ventaNube = { negocio_id: negocioId, doc_id: idLimpio, data: ventaLimpia };

                        let registrosPB = [];
                        if (pb_record_id && pb_record_id.length === 15) {
                            registrosPB = [{ id: pb_record_id, doc_id: idLimpio }];
                        } else {
                            let idEsc = idLimpio.replace(/"/g, '\\"');
                            registrosPB = await pb.collection("ventas").getFullList({
                                filter: `negocio_id = "${negocioId}" && doc_id = "${idEsc}"`,
                                requestKey: null
                            });
                        }

                        if (registrosPB.length > 0) {
                            await Promise.all(registrosPB.map(reg =>
                                pb.collection("ventas").update(reg.id, {
                                    negocio_id: negocioId,
                                    doc_id: reg.doc_id || idLimpio,
                                    data: ventaLimpia
                                }, { requestKey: null })
                            ));
                            venta.pb_record_id = registrosPB[0].id;
                        } else {
                            let creada = await pb.collection("ventas").create(ventaNube, { requestKey: null });
                            venta.pb_record_id = creada.id;
                        }

                        venta.sync_pendiente = false;
                        await dbLocal.ventas.put(venta);
                        console.log(`☁️ Venta/Devolución #${idLimpio} sincronizada exitosamente.`);
                        await esperar(200);
                    } catch (err) {
                        if (err?.data?.doc_id?.code === 'validation_not_unique') {
                            venta.sync_pendiente = false;
                            await dbLocal.ventas.put(venta);
                        } else {
                            break;
                        }
                    }
                }
            }
        }
    } catch (e) {
        console.error("❌ Error en el Sincronizador Híbrido Fantasma:", e);
    } finally {
        window.sincronizandoEnProceso = false;
    }
};

// ⏰ Disparador automático cada 60 segundos
setInterval(() => {
    if (typeof window.sincronizadorFantasma === 'function') {
        window.sincronizadorFantasma();
    }
}, 60000);

// 🌐 Disparador reactivo: en cuanto regresa el internet, sube todo inmediatamente
window.addEventListener('online', () => {
    console.log("🌐 Conexión restablecida. Activando Sincronizador Fantasma...");
    if (typeof window.sincronizadorFantasma === 'function') {
        window.sincronizadorFantasma();
    }
});
// 🛡️ VALIDADOR: ¿El usuario actual tiene derecho a ver las alertas?
function puedeVerAlertaStock() {
    // 1. Si la función está apagada en ajustes, nadie la ve.
    if (!window.configAlertasStock.activa) return false;

    // 2. Revisamos quién tiene la sesión abierta (ajusta la variable según cómo manejes tu cajero actual)
    let rolUsuarioActual = "Admin"; // <-- Cambia esto por tu variable real, ej: window.cajeroLogueado.rol o similar
    if (typeof usuarioActual !== 'undefined' && usuarioActual.rol) {
        rolUsuarioActual = usuarioActual.rol;
    } else if (typeof cajeroActivo !== 'undefined' && cajeroActivo !== 'Admin') {
        rolUsuarioActual = "Cajero";
    }

    // 3. Verificamos los permisos
    if (window.configAlertasStock.permiso === 'Todos') {
        return true; // Todos pueden verlo
    } else {
        // Solo el Admin puede verlo
        return rolUsuarioActual === 'Admin';
    }
}
// =========================================================================
// 🧀 LÓGICA DEL MODO CREMERÍA (FASE 1)
// =========================================================================
let carritoCremeria = [];

window.categoriaModoCremeria = 'CREMERIA'; // Pestaña por defecto

window.abrirModoCremeria = function() {
    document.getElementById('modal_cremeria').style.display = 'flex';
    carritoCremeria = []; // Limpiamos el ticket virtual
    window.categoriaModoCremeria = 'CREMERIA'; // Siempre abre en Cremería
    dibujarCarritoCremeria();
    dibujarBotonesCremeria();
};

// Función para cuando tocan una pestaña diferente
window.cambiarTabCremeria = function(categoria) {
    window.categoriaModoCremeria = categoria;
    dibujarBotonesCremeria(); // Refrescamos los botones
};

// Variable para guardar el motor de la cámara
window.escanerFisico = null;

// 1. Encender la cámara
window.escanearEnCremeria = function() {
    document.getElementById('visor_camara_cremeria').style.display = 'flex';
    
    // Si no se ha creado el motor, lo inicializamos
    if (!window.escanerFisico) {
        window.escanerFisico = new Html5Qrcode("lector_qr");
    }
    
    // Configuramos para usar la cámara trasera ("environment")
    window.escanerFisico.start(
        { facingMode: "environment" }, 
        {
            fps: 10, // Cuántas fotos por segundo toma para analizar
            qrbox: { width: 250, height: 150 } // El cuadrito donde debe ir el código
        },
        (codigoDecodificado) => {
            // ¡ÉXITO! Encontró un código
            cerrarCamaraCremeria();
            procesarCodigoEscaneado(codigoDecodificado);
        },
        (error) => {
            // Fallo normal (cuando la cámara está viendo pero aún no enfoca el código)
            // No hacemos nada, que siga intentando
        }
    ).catch(err => {
        alert("⚠️ No se pudo acceder a la cámara. Revisa los permisos de tu navegador.");
        cerrarCamaraCremeria();
    });
};

// 2. Apagar la cámara
window.cerrarCamaraCremeria = function() {
    document.getElementById('visor_camara_cremeria').style.display = 'none';
    if (window.escanerFisico) {
        // Detenemos el video para no gastar batería
        window.escanerFisico.stop().catch(e => console.log("Cámara ya estaba detenida."));
    }
};

// 3. Buscar el producto que leyó la cámara
window.procesarCodigoEscaneado = function(codigo) {
    let codLimpio = String(codigo).trim();
    // Buscamos el producto en todo el inventario
    let prodEncontrado = Object.values(window.inv || {}).find(p => 
        String(p.codigo) === codLimpio || String(p.cod) === codLimpio || String(p.id) === codLimpio
    );
    
    if(prodEncontrado) {
        // Lo mandamos a la función que ya tenías para preguntar cantidad
        agregarProdCremeria(prodEncontrado.id); 
    } else {
        alert("❌ Código no encontrado en el inventario: " + codLimpio);
    }
};

window.dibujarBotonesCremeria = function() {
    let tabsCont = document.getElementById('tabs_cremeria');
    let tabs = [
        { id: 'CREMERIA', nombre: '🧀 Cremería', palabraClave: 'CREMERIA' }, 
        { id: 'PANADERIA', nombre: '🥐 Panadería', palabraClave: 'PANADERIA' },
        { id: 'CROQUETA', nombre: '🐕 Croquetas', palabraClave: 'CROQUETA' }
    ];

    if(tabsCont) {
        let htmlTabs = tabs.map(t => {
            let esActivo = (window.categoriaModoCremeria === t.id);
            let bg = esActivo ? '#0d6efd' : '#e9ecef';
            let col = esActivo ? 'white' : '#555';
            return `<button onclick="cambiarTabCremeria('${t.id}')" style="flex:1; padding:15px 5px; border:none; border-radius:8px; font-weight:bold; font-size:16px; cursor:pointer; background:${bg}; color:${col}; transition:0.2s; box-shadow: ${esActivo ? '0 4px 6px rgba(13,110,253,0.3)' : 'none'};">${t.nombre}</button>`;
        }).join('');
        htmlTabs += `<button onclick="escanearEnCremeria()" style="flex:1; padding:15px 5px; border:none; border-radius:8px; font-weight:bold; font-size:16px; cursor:pointer; background:#198754; color:white; transition:0.2s; box-shadow: 0 4px 6px rgba(25,135,84,0.3);">📷 Escanear</button>`;
        tabsCont.innerHTML = htmlTabs;
    }

    let grid = document.getElementById('grid_cremeria');
    let html = '';
    
    let productos = [];
    try {
        let inventarioReal = (typeof inv !== 'undefined') ? inv : (window.inv || {});
        let invKeys = Object.keys(inventarioReal);
        for (let i = 0; i < invKeys.length; i++) {
            let clave = invKeys[i];
            let prod = inventarioReal[clave];
            if (prod && typeof prod === 'object') {
                prod.id = clave; 
                productos.push(prod);
            }
        }
    } catch(e) {
        console.error("Error leyendo inventario:", e);
    }

    let pestañaActual = tabs.find(t => t.id === window.categoriaModoCremeria);
    let palabraBuscada = (pestañaActual ? pestañaActual.palabraClave : window.categoriaModoCremeria).toUpperCase().trim();
    const limpiarTexto = (str) => String(str).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase().trim();
    let palabraLimpia = limpiarTexto(palabraBuscada);

    let productosFiltrados = productos.filter(p => {
        let deptoCrudo = p.dep || p.depto || p.departamento || p.categoria || p.grupo || '';
        return limpiarTexto(deptoCrudo).includes(palabraLimpia);
    });

    if (window.metricasVentasCache) {
        productosFiltrados.sort((a, b) => {
            let codA = String(a.id).trim();
            let codB = String(b.id).trim();
            let ventasA = window.metricasVentasCache[codA] ? window.metricasVentasCache[codA].totalVendidas : 0;
            let ventasB = window.metricasVentasCache[codB] ? window.metricasVentasCache[codB].totalVendidas : 0;
            return ventasB - ventasA; 
        });
    }

    let topProductos = productosFiltrados.slice(0, 40);

    topProductos.forEach(p => {
        let nomLimpio = p.nom ? (p.nom.length > 25 ? p.nom.substring(0, 25) + '...' : p.nom) : 'Sin nombre';
        let tipoProd = p.tipo || 'pieza'; // Detectamos si es pieza o granel
        
        // 🚨 Reemplazamos el onclick por los 4 sensores táctiles y evitamos el click derecho nativo
        html += `<button 
                    oncontextmenu="event.preventDefault();" 
                    onpointerdown="iniciarPresion(event, '${p.id}')" 
                    onpointerup="terminarPresion(event, '${p.id}', '${tipoProd}')" 
                    onpointerleave="cancelarPresion()" 
                    onpointercancel="cancelarPresion()"
                    style="background: white; border: 2px solid #0d6efd; border-radius: 12px; padding: 15px 10px; font-size: 14px; font-weight: bold; color: #333; cursor: pointer; box-shadow: 0 4px 6px rgba(0,0,0,0.1); display: flex; flex-direction: column; align-items: center; text-align: center; transition: 0.1s; user-select: none; -webkit-user-select: none; touch-action: manipulation;">
                    ${nomLimpio}
                    <small style="font-size: 14px; color: #198754; margin-top: 8px;">$${parseFloat(p.pv || 0).toFixed(2)}</small>
                 </button>`;
    });

    if(html === '') {
        html = `<h3 style="color:#888; grid-column: 1 / -1; text-align:center; padding: 40px;">No se encontraron productos en "${window.categoriaModoCremeria}".</h3>`;
    }
    grid.innerHTML = html;
};
window.cerrarModoCremeria = function() {
    document.getElementById('modal_cremeria').style.display = 'none';
};



// Variable temporal para recordar qué estamos despachando
window.productoActualCremeria = null; 

// Variable temporal para recordar qué estamos despachando
window.productoActualCremeria = null; 
// 🌟 Nueva memoria para saber si estamos tecleando Kilos o Pesos
window.modoIngresoCremeria = 'CANTIDAD'; 

window.agregarProdCremeria = function(idProducto) {
    let inventarioReal = (typeof inv !== 'undefined') ? inv : (window.inv || {});
    let prod = inventarioReal[idProducto];
    
    if(!prod) return alert("⚠️ Error: No se encontró el producto.");

    window.productoActualCremeria = prod;
    window.productoActualCremeria.id = idProducto; 
    
    // Siempre que abrimos un producto, iniciamos en Modo Peso
    window.modoIngresoCremeria = 'CANTIDAD';

    // Restauramos el diseño del botón amarillo por si lo habían cambiado
    let btnToggle = document.getElementById('btn_toggle_modo');
    if(btnToggle) {
        btnToggle.innerHTML = '💲 De a $';
        btnToggle.style.background = '#ffc107'; 
    }

    // Preparamos el Modal
    document.getElementById('nombre_prod_cremeria').innerText = `🛒 ${prod.nom} ($${parseFloat(prod.pv||0).toFixed(2)})`;
    document.getElementById('input_cant_cremeria').value = '';
    
    generarBotonesInteligentes(idProducto);

    document.getElementById('modal_cantidad_cremeria').style.display = 'flex';
    setTimeout(() => document.getElementById('input_cant_cremeria').focus(), 100);
};

// 🌟 Función que lee el Kardex o pone los montos de Dinero
window.generarBotonesInteligentes = function(idProducto) {
    let contenedor = document.getElementById('botones_inteligentes_cant');
    let inputCont = document.getElementById('input_cant_cremeria');
    let html = '';

    if (window.modoIngresoCremeria === 'CANTIDAD') {
        inputCont.placeholder = "Otra cantidad en Kg/Pz...";
        let cantidadesComunes = [];

        // Buscamos en el Kardex
        if (window.historialKardex && window.historialKardex.length > 0) {
            let frecuencias = {};
            window.historialKardex.forEach(mov => {
                if ((mov.id === idProducto || String(mov.codigo).trim() === String(idProducto).trim()) && mov.movimiento === 'VENTA') {
                    let cant = Math.abs(parseFloat(mov.cant || mov.cantidad || mov.can || 0));
                    if (cant > 0) frecuencias[cant] = (frecuencias[cant] || 0) + 1;
                }
            });
            let ordenadas = Object.keys(frecuencias).sort((a, b) => frecuencias[b] - frecuencias[a]);
            cantidadesComunes = ordenadas.slice(0, 3).map(Number);
        }

        if (cantidadesComunes.length === 0) cantidadesComunes = [1, 0.5, 0.25]; 

        cantidadesComunes.forEach(cant => {
            let texto = cant;
            if (cant === 0.5) texto = '½ kg/pz';
            else if (cant === 0.25) texto = '¼ kg/pz';
            else if (cant === 0.75) texto = '¾ kg/pz';
            else if (cant === 1) texto = '1 kg/pz';
            
            html += `<button onclick="setCantidadCremeria(${cant})" style="background:#e9ecef; border:2px solid #0d6efd; padding:10px; border-radius:8px; font-weight:bold; color:#0d6efd; cursor:pointer; flex:1; min-width:80px; font-size:16px; transition:0.1s;">${texto}</button>`;
        });
    } 
    else {
        // 💲 MODO DINERO: Mostramos botones de billetes/monedas comunes
        inputCont.placeholder = "Otro monto en $ pesos...";
        let montosComunes = [10, 15, 20, 50]; // <--- Aquí puedes agregar o quitar montos
        
        montosComunes.forEach(monto => {
            html += `<button onclick="setCantidadCremeria(${monto})" style="background:#e8f4f8; border:2px solid #0dcaf0; padding:10px; border-radius:8px; font-weight:bold; color:#055160; cursor:pointer; flex:1; min-width:80px; font-size:16px; transition:0.1s;">$${monto}</button>`;
        });
    }
    
    contenedor.innerHTML = html;
};

// Acción rápida al tocar un botón (sea de peso o de dinero)
window.setCantidadCremeria = function(valor) {
    document.getElementById('input_cant_cremeria').value = valor;
    confirmarCantidadCremeria(); // Auto-aceptar
};

// 🔄 Alternador de Modo (El botón amarillo)
window.calcularPorDineroCremeria = function() {
    let btnToggle = document.getElementById('btn_toggle_modo');
    
    // Cambiamos el estado
    if (window.modoIngresoCremeria === 'CANTIDAD') {
        window.modoIngresoCremeria = 'DINERO';
        btnToggle.innerHTML = '⚖️ Por Peso';
        btnToggle.style.background = '#0dcaf0'; // Azul clarito para diferenciar
    } else {
        window.modoIngresoCremeria = 'CANTIDAD';
        btnToggle.innerHTML = '💲 De a $';
        btnToggle.style.background = '#ffc107'; // Regresa a amarillo
    }
    
    // Refrescamos los botones y limpiamos la barra
    generarBotonesInteligentes(window.productoActualCremeria.id);
    document.getElementById('input_cant_cremeria').value = '';
    document.getElementById('input_cant_cremeria').focus();
};

window.cerrarModalCantidad = function() {
    document.getElementById('modal_cantidad_cremeria').style.display = 'none';
    window.productoActualCremeria = null;
};

// 🧮 El Calculador Final
window.confirmarCantidadCremeria = function() {
    let valorRaw = document.getElementById('input_cant_cremeria').value;
    let valorNum = parseFloat(valorRaw);
    
    if(isNaN(valorNum) || valorNum <= 0) return alert("⚠️ Ingresa un valor válido.");

    let prod = window.productoActualCremeria;
    let cantidadFinal = valorNum;

    // Si estamos en modo dinero, dividimos los pesos entre el precio del producto
    if (window.modoIngresoCremeria === 'DINERO') {
        let precio = parseFloat(prod.pv || 0);
        if (precio <= 0) return alert("❌ El producto no tiene un precio válido asignado.");
        cantidadFinal = valorNum / precio;
        cantidadFinal = parseFloat(cantidadFinal.toFixed(3)); // Redondeamos a 3 decimales (Ej. 0.355)
    }
    
    carritoCremeria.push({
        id: prod.id,
        cod: prod.codigo || prod.cod || prod.id,
        nom: prod.nom,
        can: cantidadFinal, // Aquí se va el peso exacto ya calculado
        pv: parseFloat(prod.pv || 0),
        subtotal: cantidadFinal * parseFloat(prod.pv || 0)
    });

    dibujarCarritoCremeria();
    cerrarModalCantidad();
};


window.dibujarCarritoCremeria = function() {
    let lista = document.getElementById('carrito_cremeria');
    let totalDOM = document.getElementById('total_cremeria');
    let html = '';
    let total = 0;

    carritoCremeria.forEach((item, index) => {
        total += item.subtotal;
        html += `<div class="item-carrito-cremeria">
                    <div>
                        <span style="color:#0d6efd; margin-right:10px; cursor:pointer;" onclick="borrarItemCremeria(${index})">🗑️</span>
                        ${item.can} x ${item.nom}
                    </div>
                    <div>$${item.subtotal.toFixed(2)}</div>
                 </div>`;
    });

    if(carritoCremeria.length === 0) {
        html = '<div style="color:#aaa; text-align:center; margin-top:50px;">El ticket está vacío</div>';
    }

    lista.innerHTML = html;
    totalDOM.innerText = `$${total.toFixed(2)}`;
};

window.borrarItemCremeria = function(index) {
    carritoCremeria.splice(index, 1);
    dibujarCarritoCremeria();
};

// =========================================================
// 🖨️ FASE 2: IMPRESIÓN DE TICKET TÉRMICO Y GUARDADO
// =========================================================

window.imprimirTicketCremeria = function() {
    if(carritoCremeria.length === 0) return alert("El ticket de mostrador está vacío.");

    // 1. Generar un Folio Único
    let fecha = new Date();
    let folio = "T-" + fecha.getTime().toString().slice(-6);

    // 2. Calcular el total
    let totalTicket = carritoCremeria.reduce((sum, item) => sum + item.subtotal, 0);

    // 3. Subir el Ticket Fantasma a PocketBase (La Nube)
    let ticketFantasma = {
        folio: folio,
        fecha: fecha.toLocaleString(),
        sucursal: (typeof sucursalActual !== 'undefined') ? sucursalActual : 'General',
        articulos: [...carritoCremeria],
        total: totalTicket
    };
    
    if (typeof db !== 'undefined') {
        db.collection('tickets_cremeria').doc(folio).set(ticketFantasma);
        console.log("☁️ Ticket enviado a la nube: " + folio);
    }

    // 4. Diseñar el Recibo Térmico
    let htmlTicket = `
        <html>
        <head>
            <style>
                body { font-family: 'Courier New', Courier, monospace; font-size: 11px; margin: 0; padding: 5px; width: 190px; color: black; }
                h2 { font-size: 14px; text-align: center; margin: 4px 0; }
                h3 { font-size: 12px; text-align: center; margin: 4px 0; }
                table { width: 100%; border-collapse: collapse; margin-top: 8px; }
                th { border-bottom: 1px solid black; padding-bottom: 2px; font-size: 10px; }
                td { padding: 3px 0; font-size: 11px; }
                .center { text-align: center; }
                .right { text-align: right; }
                .line { border-bottom: 1px dashed black; margin: 8px 0; }
            </style>
        </head>
        <body>
            <h2>DESPACHO MOSTRADOR</h2>
            <div class="center">Folio: <b>${folio}</b></div>
            
            <div class="center" style="margin: 10px 0;">
                <img src="https://barcode.tec-it.com/barcode.ashx?data=${folio}&code=Code128" alt="Barcode ${folio}" style="max-width: 90%; height: 50px;">
            </div>

            <div class="center">${fecha.toLocaleString()}</div>
            
            <div class="line"></div>
            
            <table>
                <tr>
                    <th style="text-align:left">Cant</th>
                    <th style="text-align:left">Artículo</th>
                    <th style="text-align:right">Subt</th>
                </tr>
                ${carritoCremeria.map(item => `
                <tr>
                    <td style="vertical-align:top;">${item.can}</td>
                    <td>${item.nom}</td>
                    <td class="right" style="vertical-align:top;">$${item.subtotal.toFixed(2)}</td>
                </tr>
                `).join('')}
            </table>
            
            <div class="line"></div>
            
            <h2 class="right">Total: $${totalTicket.toFixed(2)}</h2>
            
            <div class="center" style="margin-top:15px; font-size:10px;">
                *** TICKET DE PRE-VENTA ***<br>
                Pase a la caja principal con este ticket para realizar su pago.
            </div>
            <br><br><br>
        </body>
        </html>
    `;

    // 5. Preparar la impresora (Pero NO imprimimos todavía)
    let iframe = document.createElement('iframe');
    iframe.style.display = 'none';
    document.body.appendChild(iframe);
    
    iframe.contentWindow.document.open();
    iframe.contentWindow.document.write(htmlTicket);
    iframe.contentWindow.document.close();

    // 🛑 6. PAUSA: Mostrar el código en la pantalla grande
    document.getElementById('codigo_generado_pantalla').innerText = folio;
    document.getElementById('modalVistaPreviaTicket').style.display = 'flex';

    // 🟢 Acción A: El usuario presiona "Imprimir"
    document.getElementById('btn_confirmar_impresion').onclick = function() {
        iframe.contentWindow.focus();
        iframe.contentWindow.print();
        limpiarYPrepararSiguiente();
    };

    // 🟢 Acción B: El usuario presiona "Listo (Anotado a mano)"
    let btnAnotado = document.querySelector('#modalVistaPreviaTicket button:first-of-type');
    btnAnotado.onclick = function() {
        limpiarYPrepararSiguiente();
    };

    // Función interna para limpiar todo después de cualquier decisión
    function limpiarYPrepararSiguiente() {
        document.getElementById('modalVistaPreviaTicket').style.display = 'none';
        carritoCremeria = [];
        dibujarCarritoCremeria();
        
        // Destruir el ticket de la memoria para que no haya duplicados
        setTimeout(() => { 
            if (iframe && iframe.parentNode) document.body.removeChild(iframe); 
        }, 1000);
    }
};
window.pasarACajaDirectoCremeria = function() {
    if(carritoCremeria.length === 0) return alert("El ticket de mostrador está vacío.");
    
    // Aquí haremos la magia de inyección en la Fase 2
    alert("🚀 ¡Preparado para la Fase 2! Aquí tomaremos el carritoCremeria y lo vaciaremos directamente en tu pantalla normal de ventas.");
};
window.pasarACajaDirectoCremeria = function() {
    if(carritoCremeria.length === 0) return alert("El ticket de mostrador está vacío.");
    
    // 1. Apuntamos al inventario real
    let inventarioReal = (typeof inv !== 'undefined') ? inv : (window.inv || {});

    // 2. Inyectamos cada queso o jamón directamente a tu caja principal (carV)
    carritoCremeria.forEach(itemCremeria => {
        let pOriginal = inventarioReal[itemCremeria.id];
        
        // Calculamos quién es el Maestro (igual que en tu handleVenta)
        let codMaestro = (pOriginal && pOriginal.grupo && inventarioReal[pOriginal.grupo]) ? pOriginal.grupo : itemCremeria.id;
        let tipoProd = pOriginal ? (pOriginal.tipo || 'pieza') : 'pieza';

        // Buscamos si el producto ya estaba escaneado en la pantalla de fondo
        let indexVenta = carV.findIndex(x => x.cod === itemCremeria.id);

        if (indexVenta > -1) {
            // Si ya estaba, solo le sumamos los gramos o piezas
            carV[indexVenta].can += itemCremeria.can;
            focusVentaIndex = indexVenta;
        } else {
            // Si es nuevo, lo agregamos con la misma estructura que exige tu sistema
            carV.push({
                cod: itemCremeria.id, 
                nom: itemCremeria.nom, 
                can: itemCremeria.can, 
                tipo: tipoProd,
                maestro_cod: codMaestro 
            });
            focusVentaIndex = carV.length - 1;
        }
    });

    // 3. ¡Magia! Le decimos a tu sistema principal que se actualice
    if (typeof renderV === 'function') {
        renderV();
    }

    // 4. Limpiamos la Cremería y cerramos la ventana flotante
    carritoCremeria = [];
    dibujarCarritoCremeria();
    cerrarModoCremeria();
    
    // Un pequeño efecto de éxito (opcional)
    console.log("✅ Productos inyectados a la caja con éxito.");
};
// ==========================================
// 🖱️ CEREBRO DE CLICKS (CORTO Y LARGO)
// ==========================================
window.timerPresionCremeria = null;
window.fuePresionLarga = false;

window.iniciarPresion = function(event, idProducto) {
    window.fuePresionLarga = false;
    // Iniciamos el cronómetro (Medio segundo para ser click largo)
    window.timerPresionCremeria = setTimeout(() => {
        window.fuePresionLarga = true;
        // 🕰️ Presión larga: Siempre abre el modal
        window.agregarProdCremeria(idProducto);
    }, 500); 
};

window.terminarPresion = function(event, idProducto, tipo) {
    if (window.timerPresionCremeria) {
        clearTimeout(window.timerPresionCremeria);
        window.timerPresionCremeria = null;

        if (!window.fuePresionLarga) {
            // ⚡ Click rápido detectado
            if (tipo === 'granel') {
                // Granel: Siempre necesita peso, abrimos modal
                window.agregarProdCremeria(idProducto);
            } else {
                // Pieza: Agregamos 1 unidad directo al ticket
                window.agregarDirectoAlCarrito(idProducto, 1);
            }
        }
    }
};

window.cancelarPresion = function() {
    // Si el dedo se resbala del botón, cancelamos todo
    if (window.timerPresionCremeria) {
        clearTimeout(window.timerPresionCremeria);
        window.timerPresionCremeria = null;
    }
};

// Función para inyectar piezas al instante
window.agregarDirectoAlCarrito = function(idProducto, cantidad) {
    let inventarioReal = (typeof inv !== 'undefined') ? inv : (window.inv || {});
    let prod = inventarioReal[idProducto];
    if(!prod) return;

    let index = carritoCremeria.findIndex(x => x.id === idProducto);
    if(index > -1) {
        carritoCremeria[index].can += cantidad; // Si ya estaba, solo sumamos 1
        carritoCremeria[index].subtotal = carritoCremeria[index].can * parseFloat(prod.pv || 0);
    } else {
        carritoCremeria.push({
            id: prod.id || idProducto,
            cod: prod.codigo || prod.cod || idProducto,
            nom: prod.nom,
            can: cantidad,
            pv: parseFloat(prod.pv || 0),
            subtotal: cantidad * parseFloat(prod.pv || 0)
        });
    }
    dibujarCarritoCremeria(); 
};
window.abrirAuditoriaBorrados = async function() {
    let modal = document.getElementById('modalAuditoriaBorrados');
    if (modal) modal.style.display = 'flex';
    await cargarAuditoriaBorrados();
};

window.cargarAuditoriaBorrados = async function() {
    let tbody = document.getElementById('lista_auditoria_borrados');
    if (!tbody) return;
    tbody.innerHTML = '<tr><td colspan="6" style="text-align:center; padding:15px; color:#666;">Cargando registros...</td></tr>';

    try {
        if (typeof pb === 'undefined') throw new Error("PocketBase no está disponible");

        let res = await pb.collection('auditoria_borrados').getList(1, 100, {
            sort: '-created'
        });

        if (!res.items || res.items.length === 0) {
            tbody.innerHTML = '<tr><td colspan="6" style="text-align:center; padding:15px; color:#888;">No hay registros de borrado.</td></tr>';
            return;
        }

        tbody.innerHTML = res.items.map(r => `
            <tr style="border-bottom:1px solid #eee;">
                <td style="padding:8px 10px; white-space:nowrap;">
                    <b>${r.fecha || ''}</b> <small style="color:#666;">${r.hora || ''}</small>
                </td>
                <td style="padding:8px 10px;">${r.cajero || 'Cajero'}</td>
                <td style="padding:8px 10px;">${r.sucursal || 'General'}</td>
                <td style="padding:8px 10px; color:#d63384; font-weight:bold;">${r.producto || 'Sin nombre'}</td>
                <td style="padding:8px 10px; text-align:center;">${r.cantidad || 1}</td>
                <td style="padding:8px 10px; text-align:center;">
                    <button onclick="eliminarRegistroAuditoria('${r.id}')" title="Eliminar registro" style="background:#fee2e2; border:1px solid #f87171; color:#dc2626; border-radius:4px; padding:3px 8px; cursor:pointer;">🗑️</button>
                </td>
            </tr>
        `).join('');
    } catch (err) {
        console.error("Error al consultar auditoría:", err);
        tbody.innerHTML = `<tr><td colspan="6" style="text-align:center; padding:15px; color:red;">Error al cargar registros: ${err.message}</td></tr>`;
    }
};

// Eliminar un solo registro
window.eliminarRegistroAuditoria = async function(id) {
    if (!confirm("¿Deseas eliminar este registro de la auditoría?")) return;
    try {
        await pb.collection('auditoria_borrados').delete(id);
        cargarAuditoriaBorrados();
    } catch (err) {
        alert("Error al eliminar el registro: " + err.message);
    }
};

// Vaciar toda la lista de PocketBase
window.vaciarAuditoriaBorrados = async function() {
    if (!confirm("⚠️ ¿Estás seguro de que deseas vaciar TODOS los registros de auditoría de la nube?")) return;
    
    let btn = event.target;
    let textoOriginal = btn.innerText;
    btn.innerText = "Borrando...";
    btn.disabled = true;

    try {
        let registros = await pb.collection('auditoria_borrados').getFullList({ fields: 'id' });
        
        // Eliminación en lotes paralelos
        await Promise.all(registros.map(r => pb.collection('auditoria_borrados').delete(r.id)));

        alert("✅ Historial de auditoría purgado por completo.");
        cargarAuditoriaBorrados();
    } catch (err) {
        alert("Error al vaciar la auditoría: " + err.message);
    } finally {
        btn.innerText = textoOriginal;
        btn.disabled = false;
    }
};// ====================================================================
// ⚡ SINCRONIZACIÓN DELTA (ATRAPA PRODUCTOS NUEVOS/EDITADOS MIENTRAS ESTABAS OFFLINE)
// ====================================================================
window.sincronizarCambiosRecientes = async function() {
    if (!navigator.onLine || typeof pb === 'undefined') return;

    console.log("⚡ Buscando cambios recientes en la nube (Sincronización Delta)...");
    try {
        // 1. Calculamos la fecha límite (Ej: Traer todo lo modificado en los últimos 3 días)
        let fechaLimite = new Date();
        fechaLimite.setDate(fechaLimite.getDate() - 3);
        let fStr = fechaLimite.toISOString().replace('T', ' ');

        // 2. Pedimos los cambios recientes en lotes suaves de 100
        let res = [];
        let pagina = 1;
        let totalPaginas = 1;

        while (pagina <= totalPaginas) {
            let lote = await pb.collection('inventario').getList(pagina, 100, {
                filter: `updated >= "${fStr}"`,
                sort: '-updated',
                requestKey: null
            });

            totalPaginas = lote.totalPages;
            if (lote.items && lote.items.length > 0) {
                res.push(...lote.items);
            } else {
                break;
            }

            pagina++;
            if (pagina <= totalPaginas) await new Promise(resolve => setTimeout(resolve, 50));
        }

        if (!res || res.length === 0) return;

        let actualizados = [];
        res.forEach(r => {
            let d = (r.data && typeof r.data === 'object') ? { ...r.data } : { ...r };
            let codOriginal = d.id || r.doc_id || r.id;
            
            d.id = String(codOriginal).trim();
            if (!d.id || d.id === 'undefined' || d.id === 'null') return;

            const actualRAM = window.inv ? window.inv[d.id] : null;
            if (actualRAM) {
                // 🛡️ 1. Si este producto tiene un cambio de stock offline pendiente de subir, no lo pisamos
                if (actualRAM.sync_pendiente === true) return;

                // 🛡️ 2. Si la RAM tiene una actualización más reciente que la descarga Delta, no retrocedemos
                const tsRAM = Number(actualRAM.updatedAt) || 0;
                const tsNube = Number(d.updatedAt) || 0;
                if (tsRAM > tsNube && tsNube > 0) return;
                if (tsRAM > 0 && tsNube === 0 && r.updated && tsRAM > new Date(r.updated).getTime()) return;
            }

            d.pb_id = r.id; // Protegemos ID de PocketBase
            d.cod = d.cod || d.id; // Protección de buscador

            // Lo inyectamos en la memoria RAM
            if (window.inv) window.inv[d.id] = d;
            actualizados.push(d);
        });

        // 3. Lo inyectamos en el disco duro local
        if (actualizados.length > 0) {
            if (window.dbLocal && dbLocal.productos) {
                await dbLocal.productos.bulkPut(actualizados).catch(()=>{});
            }
            
            // Actualizamos la copia de seguridad vieja
            try {
                localStorage.setItem("pos_precision_v6", JSON.stringify(window.inv || {}));
            } catch(eLS) {}
            
            console.log(`✅ Delta completado: ${actualizados.length} productos actualizados/nuevos integrados al equipo.`);
            
            // Refresca la vista si el usuario está en el catálogo
            if (typeof renderI === 'function' && typeof tabActual !== 'undefined' && tabActual === 'i-tab') {
                renderI();
            }
        }
    } catch (e) {
        console.warn("⚠️ Sincronización Delta en pausa:", e);
    }
};
// Lo arrancamos 4 segundos después de abrir la app
setTimeout(window.sincronizarCambiosRecientes, 4000);
// ====================================================================
// 📊 MOTOR DE ANÁLISIS LOCAL (Vuela usando IndexedDB sin internet)
// ====================================================================
window.analizarVentasLocales = async function() {
    let fInicio = document.getElementById('corte_fecha_inicio').value;
    let fFin = document.getElementById('corte_fecha_fin').value;
    let btn = document.getElementById('btn_analizar_local'); // Asegúrate de que este ID coincida con tu botón azul

    if (!fInicio || !fFin) return alert("⚠️ Selecciona un rango de fechas primero.");

    if (btn) { btn.innerText = "⏳ LEYENDO DISCO DURO..."; btn.disabled = true; }

    try {
        if (!window.dbLocal || !dbLocal.ventas) {
            throw new Error("IndexedDB no está listo.");
        }

        console.log("⚡ Extrayendo tickets desde IndexedDB...");

        // 1. Extraemos todo de golpe del disco duro (toma milisegundos)
        let todasLasVentas = await dbLocal.ventas.toArray();

        // 2. Filtramos en memoria RAM ultra rápido
        let ventasFiltradas = todasLasVentas.filter(v => {
            // Buscamos la fecha en los distintos formatos en los que pueda estar guardada
            let fechaVenta = v.fecha || (v.data && v.data.fecha) || v.created;
            if (!fechaVenta) return false;
            
            // Cortamos la fecha para que solo quede "YYYY-MM-DD" y poder compararla
            let soloFecha = String(fechaVenta).split(' ')[0].split('T')[0];
            return soloFecha >= fInicio && soloFecha <= fFin;
        });

        // 3. Pasamos las ventas encontradas a la variable global que lee tu Dashboard
        window.ventasHistoricasTemporales = ventasFiltradas;
        
        // (Opcional) Si también guardas movimientos locales, haz lo mismo aquí
        if (dbLocal.movimientos) {
            let todosLosMovs = await dbLocal.movimientos.toArray();
            window.movsHistoricosTemporales = todosLosMovs.filter(m => {
                let fMov = m.fecha || (m.data && m.data.fecha) || m.created;
                if(!fMov) return false;
                let fSolo = String(fMov).split(' ')[0].split('T')[0];
                return fSolo >= fInicio && fSolo <= fFin;
            });
        } else {
            window.movsHistoricosTemporales = [];
        }

        console.log(`✅ Análisis Local completado: ${ventasFiltradas.length} tickets encontrados en el disco duro.`);

        // 4. Disparamos el renderizado de las gráficas y totales
        if (typeof renderCorte === 'function') renderCorte();
        if (typeof calcularTotalesCorte === 'function') calcularTotalesCorte();

    } catch (e) {
        console.error("⚠️ Error leyendo DB Local:", e);
        alert("Ocurrió un error al leer el disco duro. Revisa la consola.");
    } finally {
        if (btn) { btn.innerText = "📊 ANALIZAR (LOCAL)"; btn.disabled = false; }
    }
};
// ====================================================================
// 🔄 SINCRONIZACIÓN FORZADA (SUAVE + ESCUDO + AMNESIA)
// ====================================================================
window.forzarSincronizacionInventario = async function() {
    let seguro = confirm("⚠️ ¿Quieres forzar la descarga de TODO el catálogo desde la nube?\n\nÚsalo solo si te faltan productos. Esto tomará unos segundos.");
    if (!seguro) return;

    let btn = document.getElementById('btn_sync_inventario');
    if (btn) {
        btn.innerText = "⏳ DESCARGANDO Y LIMPIANDO...";
        btn.disabled = true;
    }

    try {
        console.log("🧨 MODO EMERGENCIA: Destruyendo catálogos viejos y corruptos...");
        
        // 1. ELIMINAMOS LA MEMORIA RÁPIDA VIEJA (Para que no se aferre a ella)
        localStorage.removeItem("pos_precision_v6");
        
        // 2. Limpiamos el disco duro (IndexedDB)
        if (window.dbLocal && dbLocal.productos) {
            await dbLocal.productos.clear();
        }

        console.log("☁️ Descargando catálogo 100% fresco (Modo Suave)...");
        let invLimpio = {};
        let listaSegura = [];
        
        // Descargamos de 200 en 200
        let pagina = 1;
        let totalPaginas = 1;
        
        while(pagina <= totalPaginas) {
            console.log(`⏳ Descargando paquete ${pagina} de ${totalPaginas}...`);
            let res = await pb.collection('inventario').getList(pagina, 200, { requestKey: null });
            totalPaginas = res.totalPages;
            
            res.items.forEach(r => {
                let d = (r.data && typeof r.data === 'object') ? r.data : r;
                let codigoOriginal = d.id || r.doc_id || r.id; 
                d.id = String(codigoOriginal).trim();
                d.pb_id = r.id; 
                d.cod = d.cod || d.id; 
                invLimpio[d.id] = d;
                listaSegura.push(d);
            });
            pagina++;
        }

        console.log("💾 Guardando en Disco Duro (IndexedDB)...");
        if (window.dbLocal && dbLocal.productos) {
            await dbLocal.productos.bulkPut(listaSegura);
        }
        
        window.inv = invLimpio;
        
        // 3. Intentamos guardar en memoria rápida (Si explota, no pasa nada)
        try {
            localStorage.setItem("pos_precision_v6", JSON.stringify(window.inv));
        } catch(errMemoria) {
            console.warn("⚠️ Memoria rápida llena. Dependeremos 100% del Disco Duro (IndexedDB).");
        }

        alert(`✅ ¡Éxito! Se descargaron y guardaron ${listaSegura.length} productos.\n\nEl sistema se reiniciará completamente limpio.`);
        location.reload();

    } catch (error) {
        console.error("⚠️ Error forzando sincronización:", error);
        alert("❌ Ocurrió un error al descargar. Asegúrate de tener conexión estable a internet.");
        if (btn) {
            btn.innerText = "🔄 FORZAR DESCARGA DE CATÁLOGO";
            btn.disabled = false;
        }
    }
};
function convertirDineroAPorcentaje() {
    let descuentoDinero = parseFloat(document.getElementById('desc_masivo_dinero').value) || 0;
    let inputPorcentaje = document.getElementById('desc_masivo');

    if (descuentoDinero === 0) {
        inputPorcentaje.value = ""; 
        return;
    }

    let totalCompra = 0;
    let filas = document.querySelectorAll('#c_lista_tab tr');
    
    filas.forEach(fila => {
        // ⚠️ CAMBIA EL 3 POR EL NÚMERO DE COLUMNA DONDE ESTÁ EL COSTO UNIT.
        let inputCosto = fila.querySelector('td:nth-child(3) input'); 
        
        // ⚠️ CAMBIA EL 2 POR EL NÚMERO DE COLUMNA DONDE ESTÁ LA CANTIDAD DE PIEZAS
        let inputCantidad = fila.querySelector('td:nth-child(2) input'); 
        
        let costo = inputCosto ? (parseFloat(inputCosto.value) || 0) : 0;
        let cantidad = inputCantidad ? (parseFloat(inputCantidad.value) || 1) : 1;
        
        totalCompra += (costo * cantidad);
    });

    if (totalCompra > 0) {
        let porcentajeEquivalente = (descuentoDinero / totalCompra) * 100;
        inputPorcentaje.value = porcentajeEquivalente.toFixed(4);
    }
}
function convertirPorcentajeADinero() {
    let porcentaje = parseFloat(document.getElementById('desc_masivo').value) || 0;
    let inputDinero = document.getElementById('desc_masivo_dinero');

    // Si borras el porcentaje, se limpia la casilla de dinero
    if (porcentaje === 0) {
        inputDinero.value = ""; 
        return;
    }

    let totalCompra = 0;
    let filas = document.querySelectorAll('#c_lista_tab tr');
    
    filas.forEach(fila => {
        // Asegúrate de usar los mismos números de columna que ajustaste antes
        let inputCosto = fila.querySelector('td:nth-child(3) input'); 
        let inputCantidad = fila.querySelector('td:nth-child(2) input'); 
        
        let costo = inputCosto ? (parseFloat(inputCosto.value) || 0) : 0;
        let cantidad = inputCantidad ? (parseFloat(inputCantidad.value) || 1) : 1;
        
        totalCompra += (costo * cantidad);
    });

    if (totalCompra > 0) {
        // Regla de tres inversa para calcular el dinero
        let dineroEquivalente = (totalCompra * porcentaje) / 100;
        inputDinero.value = dineroEquivalente.toFixed(2); // Se redondea a 2 decimales para moneda
    }
}
// ====================================================================
// ⏳ RELOJ DE ARENA: CONTROL DE SUSCRIPCIONES Y PERIODO DE PRUEBA
// ====================================================================

// ====================================================================
// ⏳ RELOJ DE ARENA: 15 DÍAS DE PRUEBA + 3 DÍAS DE GRACIA + BLOQUEO
// ====================================================================
window.verificarSuscripcion = async function(forzarRefresco = true) {
    if (typeof pb === 'undefined' || !pb.authStore.isValid || !pb.authStore.model) return;

    // 🔄 1. Si hay internet, descargamos la fecha fresca de PocketBase
    if (forzarRefresco && navigator.onLine) {
        try {
            await pb.collection('users').authRefresh();
        } catch (errAuth) {
            // Si el cliente no tiene internet momentáneamente, continúa con los datos locales
            console.warn("Modo sin conexión: evaluando suscripción con datos en memoria.");
        }
    }

    let usuario = pb.authStore.model;
    let hoy = new Date();
    
    // El usuario Admin o soporte nunca caduca
    if (usuario.username === 'Admin' || (usuario.email && usuario.email.includes('admin'))) return true;

    // 2. Calculamos la fecha base de vencimiento (15 días si no tiene fecha asignada aún)
    let fechaCreacion = new Date(usuario.created);
    let fechaVencimiento = usuario.vencimiento 
        ? new Date(usuario.vencimiento) 
        : new Date(fechaCreacion.getTime() + (15 * 24 * 60 * 60 * 1000));

    // 3. Calculamos el fin del periodo de gracia (3 días extra)
    let fechaFinGracia = new Date(fechaVencimiento.getTime() + (3 * 24 * 60 * 60 * 1000));

    // Limpiamos banners o bloqueos previos si existieran
    let bannerExistente = document.getElementById('banner-gracia-suscripcion');
    if (bannerExistente) bannerExistente.remove();

    let bloqueoExistente = document.getElementById('pantalla-bloqueo-suscripcion');
    if (bloqueoExistente) bloqueoExistente.remove();

    // ================================================================
    // ESTADO 3: BLOQUEO TOTAL (Pasaron los 15 días + los 3 de gracia)
    // ================================================================
    if (hoy > fechaFinGracia) {
        let pantallaBloqueo = document.createElement('div');
        pantallaBloqueo.id = 'pantalla-bloqueo-suscripcion';
        pantallaBloqueo.style.position = 'fixed';
        pantallaBloqueo.style.top = '0';
        pantallaBloqueo.style.left = '0';
        pantallaBloqueo.style.width = '100vw';
        pantallaBloqueo.style.height = '100vh';
        pantallaBloqueo.style.backgroundColor = 'rgba(15, 23, 42, 0.98)';
        pantallaBloqueo.style.color = 'white';
        pantallaBloqueo.style.zIndex = '999999';
        pantallaBloqueo.style.display = 'flex';
        pantallaBloqueo.style.flexDirection = 'column';
        pantallaBloqueo.style.justifyContent = 'center';
        pantallaBloqueo.style.alignItems = 'center';
        pantallaBloqueo.style.fontFamily = 'Arial, sans-serif';
        pantallaBloqueo.style.padding = '20px';
        pantallaBloqueo.style.boxSizing = 'border-box';

        pantallaBloqueo.innerHTML = `
            <div style="text-align: center; max-width: 520px;">
                <div style="font-size: 60px; margin-bottom: 10px;">⏳</div>
                <h1 style="font-size: 2.2em; margin-bottom: 12px; color: #f87171;">Tu periodo de servicio ha vencido</h1>
                <p style="font-size: 1.1em; color: #cbd5e1; line-height: 1.5; margin-bottom: 25px;">
                    Tu prueba de 15 días y los 3 días de cortesía han concluido. Tus datos, inventario y ventas siguen guardados de forma segura. Para continuar operando tu caja, activa tu suscripción mensual.
                </p>
                <a href="https://mpago.la/13wn92H" target="_blank" 
                   style="background: #009ee3; color: white; padding: 14px 28px; font-size: 1.15em; font-weight: bold; text-decoration: none; border-radius: 8px; display: inline-block; box-shadow: 0 4px 10px rgba(0, 158, 227, 0.35);">
                    💳 Activar Suscripción Mensual
                </a>
                <p style="margin-top: 25px; font-size: 0.85em; color: #64748b;">
                    ¿Acabas de realizar tu pago? Recarga la página en 1 o 2 minutos mientras el sistema confirma la transacción.
                </p>
            </div>
        `;
        document.body.appendChild(pantallaBloqueo);
        return false;
    } 

    // ================================================================
    // ESTADO 2: PERIODO DE GRACIA (Día 16 al 18 - Permite venta pero avisa)
    // ================================================================
    else if (hoy > fechaVencimiento) {
        let fechaString = hoy.toISOString().split('T')[0];
        let controlMolestia = JSON.parse(localStorage.getItem('pos_aviso_gracia') || '{"fecha":"","conteo":0}');
        
        if (controlMolestia.fecha !== fechaString) {
            controlMolestia = { fecha: fechaString, conteo: 0 };
        }
        
        if (controlMolestia.conteo >= 3) return true;

        let horasRestantesGracia = Math.max(1, Math.ceil((fechaFinGracia - hoy) / (1000 * 60 * 60)));
        let diasGracia = Math.ceil(horasRestantesGracia / 24);

        let banner = document.createElement('div');
        banner.id = 'banner-gracia-suscripcion';
        banner.style.position = 'fixed';
        banner.style.top = '0';
        banner.style.left = '0';
        banner.style.width = '100%';
        banner.style.backgroundColor = '#fef08a';
        banner.style.color = '#854d0e';
        banner.style.padding = '8px 16px';
        banner.style.textAlign = 'center';
        banner.style.fontWeight = 'bold';
        banner.style.fontSize = '14px';
        banner.style.zIndex = '99999';
        banner.style.boxShadow = '0 2px 5px rgba(0,0,0,0.15)';
        banner.style.display = 'flex';
        banner.style.justifyContent = 'center';
        banner.style.alignItems = 'center';
        banner.style.gap = '12px';

        window.cerrarBannerGracia = function() {
            let b = document.getElementById('banner-gracia-suscripcion');
            if (b) b.remove();
            controlMolestia.conteo++;
            localStorage.setItem('pos_aviso_gracia', JSON.stringify(controlMolestia));
        };

        banner.innerHTML = `
            <div style="flex-grow: 1;">
                ⚠️ Tu prueba gratuita ha finalizado. Tienes un periodo de gracia de <b>${diasGracia} día(s)</b> antes de que el sistema se pause.
                <a href="https://mpago.la/13wn92H" target="_blank" 
                   style="background: #854d0e; color: white; padding: 4px 12px; border-radius: 4px; text-decoration: none; font-size: 12px; margin-left: 10px;">
                    Suscribirme ahora
                </a>
            </div>
            <button onclick="cerrarBannerGracia()" style="background: transparent; border: none; font-size: 18px; color: #854d0e; cursor: pointer; font-weight: bold; padding: 0 10px;">✕</button>
        `;
        
        document.body.prepend(banner);
        return true;
    }

    // ================================================================
    // ESTADO 1: PRUEBA / SUSCRIPCIÓN ACTIVA (Acceso libre)
    // ================================================================
    else {
        let diasRestantes = Math.ceil((fechaVencimiento - hoy) / (1000 * 60 * 60 * 24));
        console.log(`⏱️ Periodo activo: quedan ${diasRestantes} día(s).`);
        return true;
    }
};

// Disparamos la revisión en cuanto el sistema carga
setTimeout(() => {
    if (typeof window.verificarSuscripcion === 'function') window.verificarSuscripcion();
}, 2000);
// ====================================================================
// 🚀 SISTEMA SAAS: REGISTRO DE NUEVOS CLIENTES
// ====================================================================
window.registrarNuevoNegocio = async function() {
    let btn = document.getElementById('btn_crear_cuenta');
    
    let nombrePersonal = document.getElementById('reg_nombre') ? document.getElementById('reg_nombre').value.trim() : "Admin";
    let negocio = document.getElementById('reg_negocio').value.trim();
    let email = document.getElementById('reg_correo').value.trim().toLowerCase();
    let pass = document.getElementById('reg_pass').value;
    let quiereCatalogo = document.getElementById('reg_cargar_catalogo') ? document.getElementById('reg_cargar_catalogo').checked : false;

    if (!nombrePersonal || !negocio || !email || !pass) return alert("⚠️ Por favor llena todos los campos.");
    if (pass.length < 8) return alert("⚠️ La contraseña debe tener al menos 8 caracteres.");
    if (typeof pb === 'undefined') return alert("❌ Error de conexión.");

    // 🛡️ 1. CAPTCHA BLINDADO: Si es el primer intento y no hay código generado, asume el 8 del HTML
    let inputCaptcha = document.getElementById('reg_captcha');
    if (inputCaptcha) {
        let valorIngresado = parseInt(inputCaptcha.value.trim(), 10);
        
        // Si window.captchaCorrecto está vacío, la respuesta correcta obligatoria es 8 (5+3)
        let valorCorrecto = (typeof window.captchaCorrecto !== 'undefined' && !isNaN(parseInt(window.captchaCorrecto, 10))) 
                            ? parseInt(window.captchaCorrecto, 10) 
                            : 8;

        if (isNaN(valorIngresado) || valorIngresado !== valorCorrecto) {
            if (typeof prepararCaptcha === 'function') prepararCaptcha();
            return alert("🤖 Respuesta de seguridad incorrecta. Por favor, resuelve la nueva suma matemática.");
        }
    }

    btn.disabled = true;
    btn.innerText = "Creando tu sistema... ⏳";
    
    // 🧹 2. PURGA DE MEMORIA: Borramos los rastros de "Matriz" de pruebas anteriores
    localStorage.removeItem('pos_sucursal_v1');
    localStorage.removeItem('pos_sucursal_actual');
    localStorage.removeItem('pos_usuarios_v1');
    window.sucursalActual = null;
    
    try {
        let sufijoUnico = Date.now().toString().slice(-6);
        let nombreLimpio = negocio.toLowerCase().replace(/[^a-z0-9]/g, '');
        let nuevoNegocioId = `neg_${nombreLimpio}_${sufijoUnico}`;
            
        let fechaActual = new Date();
        fechaActual.setDate(fechaActual.getDate() + 15);
        let fechaVencimiento = fechaActual.toISOString().replace('T', ' ');

        let datosUsuario = {
            "email": email,
            "password": pass,
            "passwordConfirm": pass,
            "name": negocio,
            "negocio_id": nuevoNegocioId,
            "vencimiento": fechaVencimiento, 
            "nombrePersonal": nombrePersonal,
            "emailVisibility": true
        };
        let aceptoTerminos = document.getElementById('reg_aceptar_terminos');
if (aceptoTerminos && !aceptoTerminos.checked) {
    return alert("⚠️ Debes aceptar los Términos y Condiciones para continuar.");
}

        // ☁️ CREAR USUARIO EN POCKETBASE
        await pb.collection('users').create(datosUsuario, { requestKey: null });
        try { await pb.collection('users').requestVerification(email); } catch(errMail) {}

        if (typeof pb !== 'undefined' && pb.realtime) pb.realtime.disconnect();
        await pb.collection('users').authWithPassword(email, pass, { requestKey: null });
        localStorage.setItem('pos_negocio_id_saas', pb.authStore.model.negocio_id);

        let sucursalInicial = negocio || "Principal";

        // 🏢 CREAMOS LA SUCURSAL OFICIAL (Obligamos a la base de datos a reconocerla)
        try {
            await pb.collection('sucursales').create({
                nombre: sucursalInicial,
                negocio_id: nuevoNegocioId,
                activa: true
            }, { requestKey: null });
        } catch (eSuc) { console.warn("Aviso crear sucursal:", eSuc); }

        // 🔑 CREAR ADMIN CON PIN Y SUCURSAL REAL
        let datosAdmin = { 
            usuario: "Admin", 
            nombre: "Admin", 
            pin: pass, 
            sucursal: sucursalInicial, 
            tabs: ["v-tab", "c-tab", "prov-tab", "k-tab", "i-tab", "cli-tab", "pro-tab", "rec-tab", "r-tab", "u-tab", "kardex-tab", "audi-tab"], 
            permisos: ["inv_ciego", "auditoria"] 
        };

        window.usuariosData = { "Admin": datosAdmin };
        try { 
            localStorage.setItem("pos_usuarios_v1", JSON.stringify(window.usuariosData)); 
            localStorage.setItem('pos_sucursal_v1', sucursalInicial);
            localStorage.setItem('pos_sucursal_actual', sucursalInicial);
            window.sucursalActual = sucursalInicial; // Forzamos la variable global
        } catch(e){}

        try {
            await pb.collection('usuarios').create({ 
                doc_id: "Admin", 
                data: datosAdmin, 
                negocio_id: nuevoNegocioId 
            }, { requestKey: null });
        } catch(eCaj) {}

        localStorage.setItem('pos_usa_catalogo_base', quiereCatalogo ? 'si' : 'no');
        try {
            await pb.collection('config').create({
                doc_id: 'catalogo_base_preferencia',
                data: { activado: quiereCatalogo }
            }, { requestKey: null });
        } catch(ePref) {}

        if (quiereCatalogo) {
            btn.innerText = "Instalando catálogo base... 📦";
            try {
                let respuesta = await fetch('./catalogo_base.json?v=' + Date.now());
                if (respuesta.ok) {
                    let catalogoSugerido = await respuesta.json();
                    Object.keys(catalogoSugerido).forEach(codigo => {
                        let prod = catalogoSugerido[codigo];
                        prod.negocio_id = nuevoNegocioId;
                        prod.can = 0; prod.stock = {}; prod.inv_sucursales = {}; prod.ventas_mes_actual = 0; prod.ventas_mes_anterior = 0;
                        if (prod.sync_pendiente) delete prod.sync_pendiente;
                    });

                    window.inv = catalogoSugerido;
                    try { localStorage.setItem("pos_precision_v6", JSON.stringify(window.inv)); } catch(e) {}
                    if (window.dbLocal && dbLocal.inventario) await dbLocal.inventario.bulkPut(Object.values(catalogoSugerido)).catch(() => {});

                    setTimeout(() => {
                        if (typeof subirCatalogoFondo === 'function') subirCatalogoFondo(catalogoSugerido);
                    }, 4000);
                }
            } catch (errCatalogo) {}
        } else {
            window.inv = {};
            try { localStorage.setItem("pos_precision_v6", JSON.stringify({})); } catch(e) {}
            if (window.dbLocal && dbLocal.inventario) await dbLocal.inventario.clear();
        }

        if (typeof conectarDBLocal === 'function') conectarDBLocal();

        document.getElementById('modalRegistro').style.display = 'none';
        pb.authStore.clear();
        
        alert(`✅ ¡Tu cuenta ha sido creada exitosamente, ${nombrePersonal}!\n\n🔒 Por seguridad, tu acceso está bloqueado temporalmente.\n\nTe hemos enviado un correo a ${email}. Debes abrirlo y hacer clic en el botón de "Verificar" antes de poder entrar a tu Punto de Venta.`);

        // 🔄 RECARGA OBLIGATORIA
        window.location.reload();

    } catch (error) {
        console.error("Error al registrar:", error);
        alert("❌ Error al crear la cuenta. Verifica que el correo no esté en uso.");
        btn.disabled = false;
        btn.innerText = "Comenzar ahora 🚀";
    }
};
// ====================================================================
// 🔗 GESTOR DE TERMINALES SAAS (VINCULACIÓN Y CAJEROS)
// ====================================================================

// ====================================================================
// 🔗 GESTOR DE TERMINALES SAAS (VINCULACIÓN INMEDIATA)
// ====================================================================

window.revisarEstadoTerminalSaaS = async function() {
    let formSaaS = document.getElementById('form_vincular_terminal');
    let formPIN = document.getElementById('form_cajeros_pin');
    let titulo = document.getElementById('login_titulo');

    if (typeof pb !== 'undefined' && pb.authStore.isValid) {
        
        // Cambiamos la interfaz de inmediato
        if(formSaaS) formSaaS.style.display = 'none';
        if(formPIN) formPIN.style.display = 'flex';
        if(titulo) titulo.innerHTML = '➡️ Iniciar Sesión';

        try {
            // Descarga veloz de los cajeros desde la nube
            let records = await pb.collection('usuarios').getFullList({ requestKey: null });
            let nuevosCajeros = {};
            
            if (records.length > 0) {
               records.forEach(r => {
                    let nombreCajero = r.usuario || r.nombre || r.cajero || r.name;
                    
                    // 🛡️ Filtro Anti-Fantasmas: Ignoramos "undefined", "null" y también rechazamos si el nombre es igual al ID de PocketBase
                    if (nombreCajero && nombreCajero !== "undefined" && nombreCajero !== "null" && nombreCajero !== r.id) {
                        nuevosCajeros[nombreCajero] = { 
                            pin: r.pin, 
                            tabs: r.tabs || ["v-tab", "c-tab", "prov-tab", "k-tab", "i-tab", "cli-tab", "pro-tab", "rec-tab", "r-tab", "u-tab", "kardex-tab", "audi-tab"], 
                            permisos: r.permisos || [] 
                        };
                    }
                });
            }

            if (Object.keys(nuevosCajeros).length === 0) {
                nuevosCajeros["Admin"] = { pin: "1234", tabs: ["v-tab", "c-tab", "prov-tab", "k-tab", "i-tab", "cli-tab", "pro-tab", "rec-tab", "r-tab", "u-tab", "kardex-tab", "audi-tab"], permisos: ["inv_ciego", "auditoria"] };
            }

            // Exterminio final por si quedó guardado en memoria
            delete nuevosCajeros["undefined"];

            window.usuariosData = nuevosCajeros;
            try { localStorage.setItem("pos_usuarios_v1", JSON.stringify(window.usuariosData)); } catch(e){}
            
        } catch(e) {
            console.warn("No se pudieron cargar cajeros de la nube, usando memoria local.");
            if (window.usuariosData && window.usuariosData["undefined"]) delete window.usuariosData["undefined"];
        }

        // Llenamos la lista desplegable usando nuestro filtro estricto
        if (typeof initLoginSelect === 'function') {
            initLoginSelect();
        } else if (typeof filtrarUsuariosPorSucursal === 'function') {
            filtrarUsuariosPorSucursal();
        }
        // 📦 DESCARGA CONDICIONADA DEL CATÁLOGO BASE
        // 🔄 RESTAURADOR INTELIGENTE DE INVENTARIO (PARA TERMINALES NUEVAS O TRAS BORRAR CACHÉ)
        setTimeout(async () => {
            let totalLocal = (typeof inv !== 'undefined') ? Object.keys(inv).length : 0;
            
            if (totalLocal === 0) {
                let miNegocioId = pb.authStore.model.negocio_id;
                console.log("📦 Terminal sin inventario local. Verificando estado en la nube...");

                // 1. Revisamos en la nube si este negocio eligió usar catálogo base
                let debeCargarBase = false;
                try {
                    let conf = await pb.collection('config').getFirstListItem(`doc_id="catalogo_base_preferencia" && negocio_id="${miNegocioId}"`, { requestKey: null });
                    debeCargarBase = conf && conf.data && conf.data.activado === true;
                } catch(e) {
                    // Si no hay registro en config, revisamos memoria local de respaldo
                    debeCargarBase = localStorage.getItem('pos_usa_catalogo_base') === 'si';
                }

                let inventarioFinal = {};

                // 2. Si eligió catálogo base, cargamos la plantilla inicial
                if (debeCargarBase) {
                    try {
                        console.log("📥 Descargando plantilla de catálogo base...");
                        let res = await fetch('./catalogo_base.json?v=' + Date.now());
                        if (res.ok) {
                            inventarioFinal = await res.json();
                            Object.keys(inventarioFinal).forEach(k => {
                                inventarioFinal[k].negocio_id = miNegocioId;
                                inventarioFinal[k].can = 0;
                                inventarioFinal[k].stock = {};
                                inventarioFinal[k].inv_sucursales = {};
                            });
                        }
                    } catch(errBase) {
                        console.warn("Aviso al cargar archivo base:", errBase);
                    }
                }

                // 3. 🚀 RESCATE DE LA NUBE: Descargamos los productos que el cliente ha editado o creado
                try {
                    console.log("☁️ Sincronizando productos personalizados desde PocketBase...");
                    let productosNube = await pb.collection('inventario').getFullList({
                        filter: `negocio_id="${miNegocioId}"`,
                        requestKey: null
                    });

                    // Fusionamos: los productos de la nube sobreescriben la base con sus stocks y costos reales
                    productosNube.forEach(rec => {
                        let prodData = rec.data || rec;
                        let codigo = rec.doc_id || prodData.cod;
                        if (codigo) {
                            inventarioFinal[codigo] = prodData;
                        }
                    });

                    console.log(`✅ Inventario restaurado: ${Object.keys(inventarioFinal).length} productos listos.`);
                } catch(errNube) {
                    console.warn("Aviso al sincronizar productos de la nube:", errNube);
                }

                // 4. Guardamos todo en el disco duro local de este nuevo navegador
                window.inv = inventarioFinal;
                try { localStorage.setItem("pos_precision_v6", JSON.stringify(window.inv)); } catch(e){}
                if (window.dbLocal && dbLocal.inventario) {
                    await dbLocal.inventario.bulkPut(Object.values(window.inv)).catch(()=>{});
                }
                if (typeof renderI === 'function') renderI();
                if (typeof renderTablaInventario === 'function') renderTablaInventario();
            }
        }, 1200);
    } else {
        if(formSaaS) formSaaS.style.display = 'flex';
        if(formPIN) formPIN.style.display = 'none';
        if(titulo) titulo.innerHTML = '🔗 Vincular Computadora';
    }
    
};

window.vincularTerminalSaaS = async function(event) { // 👈 Se agregó 'event'
    let em = document.getElementById('login_saas_email').value.trim().toLowerCase();
    let pa = document.getElementById('login_saas_pass').value;
    
    if(!em || !pa) return alert("⚠️ Ingresa correo y contraseña de administrador.");

    // Evitamos errores si el 'event' no llega directo del HTML
    let btn = event ? event.target : document.activeElement; 
    let textoOriginal = btn.innerText || "VINCULAR TERMINAL 🔗";
    
    btn.innerText = "Vinculando e Iniciando... ⏳";
    btn.disabled = true;

    try {
        // 🛑 APAGAMOS EL RADAR PARA EVITAR EL CHOQUE DE CREDENCIALES
        if (typeof pb !== 'undefined' && pb.realtime) pb.realtime.disconnect();

        // Autenticación en la Nube (SaaS)
        await pb.collection('users').authWithPassword(em, pa, { requestKey: null });
        if (typeof conectarDBLocal === 'function') conectarDBLocal();
        localStorage.setItem('pos_negocio_id_saas', pb.authStore.model.negocio_id);
        
        document.getElementById('login_saas_email').value = '';
        document.getElementById('login_saas_pass').value = '';
        
        await revisarEstadoTerminalSaaS();
        
        // ✨ LA MAGIA AQUÍ: Sincronizamos forzosamente el PIN del Admin con la contraseña SaaS
        if (typeof usuariosData !== 'undefined') {
            if (!usuariosData["Admin"]) usuariosData["Admin"] = { nombre: "Admin", rol: "admin" };
            usuariosData["Admin"].pin = pa; // 👈 Clona la contraseña al PIN
            
            // Guarda el cambio (Cambia 'pos_usuarios_v1' si tu localStorage de usuarios se llama diferente)
            localStorage.setItem('pos_usuarios_v1', JSON.stringify(usuariosData)); 
        }
        
        // Auto-Login de Cajero local
        let selectUser = document.getElementById('login_user');
        let inputPin = document.getElementById('login_pin');
        if(selectUser && inputPin) {
            selectUser.value = "Admin";
            inputPin.value = pa; 
            await intentarLogin(); 
        }
        
    } catch(e) {
        alert("❌ Acceso denegado. Correo o contraseña incorrectos.");
        btn.innerText = textoOriginal;
        btn.disabled = false;
    }
};

// ⚡ Ejecutar revisión al cargar el sistema
setTimeout(() => {
    if(typeof revisarEstadoTerminalSaaS === 'function') revisarEstadoTerminalSaaS();
}, 1000);
// ====================================================================
// 🔓 DESVINCULAR TERMINAL SAAS
// ====================================================================
window.desvincularTerminal = async function() {
    let confirmar = confirm("⚠️ ¿Estás seguro de que deseas desvincular esta terminal?\n\nSe borrará por completo la base de datos local y el sistema quedará como nuevo.");
    if (!confirmar) return;

    try {
        // 1. Apagar radares y desconectar PocketBase
        if (typeof pb !== 'undefined') {
            if (pb.realtime) pb.realtime.disconnect();
            if (pb.authStore) pb.authStore.clear();
        }

        // 2. Cerrar conexiones activas de IndexedDB para que no bloquee el borrado
        if (window.dbLocal && typeof dbLocal.close === 'function') {
            dbLocal.close();
        }

        // 3. BOMBA NUCLEAR: Borrar TODAS las bases de datos locales existentes (sin importar cómo se llamen)
        if (window.indexedDB) {
            if (indexedDB.databases) {
                const bases = await indexedDB.databases();
                for (let b of bases) {
                    if (b.name) {
                        console.log("🗑️ Eliminando base local:", b.name);
                        indexedDB.deleteDatabase(b.name);
                    }
                }
            } else {
                indexedDB.deleteDatabase("POS_Database");
            }
        }

        // 4. Limpiar todo el almacenamiento local y de sesión
        localStorage.clear();
        sessionStorage.clear();

        // 5. Limpiar registros de Caché del navegador
        if ('caches' in window) {
            const cacheNames = await caches.keys();
            await Promise.all(cacheNames.map(name => caches.delete(name)));
        }

        alert("✅ Terminal completamente desvinculada.");

        // 6. Recarga forzada desde cero
        window.location.href = window.location.origin + window.location.pathname;

    } catch (e) {
        console.error("Error al reiniciar terminal:", e);
        localStorage.clear();
        sessionStorage.clear();
        window.location.reload();
    }
};
window.prepararCaptcha = function() {
    let n1 = Math.floor(Math.random() * 9) + 1;
    let n2 = Math.floor(Math.random() * 9) + 1;
    window.captchaCorrecto = n1 + n2;
    let lbl = document.getElementById('lbl_captcha');
    if (lbl) lbl.innerText = `¿Cuánto es ${n1} + ${n2}?`;
    let input = document.getElementById('reg_captcha');
    if (input) input.value = '';
};
// ====================================================================
// 📧 RECUPERACIÓN DE CONTRASEÑA SAAS
// ====================================================================
window.recuperarPassword = async function() {
    let email = prompt("📧 Ingresa el correo electrónico de tu cuenta para recuperar tu contraseña:");
    
    if (!email) return;
    email = email.trim().toLowerCase();

    try {
        await pb.collection('users').requestPasswordReset(email);
        alert(`✅ Correo de recuperación enviado a:\n${email}\n\nRevisa tu bandeja de entrada (y la carpeta de SPAM). Sigue el enlace del correo para crear tu nueva contraseña.`);
    } catch(error) {
        console.error("Error al recuperar password:", error);
        alert("❌ No se pudo enviar el correo. Verifica que la dirección esté bien escrita y que tengas conexión a internet.");
    }
}; 
// ====================================================================
// 🏋️ 2. ARRANQUE PESADO (Trae los 9,000 productos y enciende radares)
// ====================================================================
window.arrancarTablasEInventario = async function() {
    console.log("☁️ PIN Correcto. Iniciando carga pesada en segundo plano...");

    // 1. Cargar la configuración de UI y sucursales
    if(typeof renderGestSucursales === 'function') renderGestSucursales();
    if(document.getElementById('ui_sucursal')) document.getElementById('ui_sucursal').value = window.sucursalActual; 
    if(document.getElementById('corte_sucursal')) document.getElementById('corte_sucursal').value = window.sucursalActual;
    if(typeof actualizarEtiquetasSucursal === 'function') actualizarEtiquetasSucursal(); 
    if(typeof cargarConfigEnUI === 'function') cargarConfigEnUI(); 

    // 2. Despertar el inventario desde IndexedDB
    if (window.dbLocal && dbLocal.productos) {
        try {
            let guardados = await dbLocal.productos.toArray();
            if (guardados && guardados.length > 0) {
                window.inv = window.inv || {};
                if (typeof inv !== 'undefined') inv = window.inv;

                guardados.forEach(p => {
                    let idProd = p.id || p.cod || p.doc_id;
                    window.inv[idProd] = p;
                    if (typeof inv !== 'undefined') inv[idProd] = p;
                });

                window.currentInvKeys = Object.keys(window.inv);
                if (typeof currentInvKeys !== 'undefined') currentInvKeys = window.currentInvKeys;
                console.log(`⚡ Inventario restaurado desde disco: ${guardados.length} productos listos.`);
            }
        } catch (e) { console.warn("⚠️ Error restaurando inventario local:", e); }
    }

    // 3. Pintar todas las tablas
    if(typeof renderI === 'function') renderI(); 
    if(typeof renderClientes === 'function') renderClientes(); 
    if(typeof renderProveedores === 'function') renderProveedores(); 
    if(typeof renderPromos === 'function') renderPromos(); 
    if(typeof renderUsuarios === 'function') renderUsuarios(); 
    if(typeof actualizarContadorPausadas === 'function') actualizarContadorPausadas(); 
    if(typeof actualizarContadorRecepciones === 'function') actualizarContadorRecepciones();
    if(typeof renderCorte === 'function') renderCorte();
    if(typeof renderKardex === 'function') renderKardex();

    // 4. Encender Radares de la Nube (Con retraso de 1 segundo para no trabar la PC)
    setTimeout(() => {
        if(typeof sincronizarCambiosRecientes === 'function') window.sincronizarCambiosRecientes();
        if(typeof iniciarRadar === 'function') window.iniciarRadar();
        if(typeof iniciarRadarTransferencias === 'function') window.iniciarRadarTransferencias();
    }, 1000);
};
// 🛡️ PARCHE DEFINITIVO ANTI-F5 PARA MOVIMIENTOS Y ABONOS
window.addEventListener('load', async function() {
    console.log("⚡ Recuperando movimientos y abonos para el Corte de Caja...");
    try {
        let mapaM = {};
        
        // 1. Rescatamos la sesión en RAM (por si acaso)
        (window.movimientos || []).forEach(m => mapaM[m.id] = m);

        // 2. Rescatamos del disco duro local (Súper rápido)
        if (window.dbLocal && window.dbLocal.movimientos) {
            let movsLocales = await window.dbLocal.movimientos.toArray();
            movsLocales.forEach(m => mapaM[m.id] = m);
        }
        
        // 3. Sincronizamos con PocketBase (La nube)
        if (typeof pb !== 'undefined' && navigator.onLine) {
            let movsNube = await pb.collection('movimientos').getFullList({ requestKey: null });
            movsNube.forEach(r => { 
                let m = r.data || r; 
                m.id = m.id || r.id; 
                mapaM[m.id] = m; 
            });
        }

        // 4. Consolidamos e inyectamos a la variable global
        window.movimientos = Object.values(mapaM);
        console.log("✅ Movimientos y abonos restaurados con éxito:", window.movimientos.length);
        
        // 5. Forzamos al Dashboard a recalcular y borrar los ceros
        setTimeout(() => {
            if (typeof window.renderCorte === 'function') window.renderCorte();
            if (typeof window.calcularTotalesCorte === 'function') window.calcularTotalesCorte();
        }, 500);

    } catch(e) {
        console.warn("⚠️ Error restaurando movimientos en el arranque:", e);
    }
});
// =======================================================
// 📷 SISTEMA INTELIGENTE DE CÁMARA (CLIC LARGO / DOBLE TOQUE)
// =======================================================
let html5QrcodeScannerGlobal = null;
let inputDestinoEscaneo = null;
let timerClicLargo = null;
let posInicioX = 0;
let posInicioY = 0;
let ultimoToque = 0;

function inicializarEscaneoTactil() {
    // Detecta cualquier input de escaneo, códigos o búsqueda
    const selectores = 'input[placeholder*="Escanear"], input[placeholder*="escanear"], input[placeholder*="Código"], input[placeholder*="codigo"], input[id*="buscar_inv"], input[id*="scan"]';

    // 1. INICIO DEL TOQUE (Touch o Mouse)
    document.addEventListener('touchstart', function(e) {
        let input = e.target.closest(selectores);
        if (!input) return;

        let touch = e.touches[0];
        posInicioX = touch.clientX;
        posInicioY = touch.clientY;

        // --- DETECCIÓN DE DOBLE TOQUE RÁPIDO (< 300ms) ---
        let ahora = Date.now();
        if (ahora - ultimoToque < 300) {
            cancelarTimer();
            e.preventDefault(); // Evita abrir teclado
            abrirCamaraGlobal(input);
            return;
        }
        ultimoToque = ahora;

        // --- DETECCIÓN DE CLIC LARGO (700ms) ---
        timerClicLargo = setTimeout(() => {
            if (navigator.vibrate) navigator.vibrate(60); // Vibración de confirmación
            abrirCamaraGlobal(input);
            timerClicLargo = null;
        }, 700);
    }, { passive: false });

    // 2. MOVIMIENTO DEL DEDO (Tolerancia a micro-temblores)
    document.addEventListener('touchmove', function(e) {
        if (!timerClicLargo) return;
        let touch = e.touches[0];
        let diffX = Math.abs(touch.clientX - posInicioX);
        let diffY = Math.abs(touch.clientY - posInicioY);

        // Si el usuario realmente arrastra la pantalla más de 15px, se cancela para permitir scroll
        if (diffX > 15 || diffY > 15) {
            cancelarTimer();
        }
    });

    // 3. LEVANTAR EL DEDO O CANCELAR
    document.addEventListener('touchend', cancelarTimer);
    document.addEventListener('touchcancel', cancelarTimer);

    // 4. EVITAR EL MENÚ "PEGAR/COPIAR" DEL CELULAR AL MANTENER PRESIONADO
    document.addEventListener('contextmenu', function(e) {
        if (e.target.closest(selectores)) {
            e.preventDefault();
        }
    });
}

function cancelarTimer() {
    if (timerClicLargo) {
        clearTimeout(timerClicLargo);
        timerClicLargo = null;
    }
}


// 📷 ABRIR MODAL Y TRANSMITIR VIDEO (Con detección de hardware y fallback PC/Móvil)
async function abrirCamaraGlobal(input) {
    if (window._iniciandoCamara) return;
    window._iniciandoCamara = true;

    inputDestinoEscaneo = input;
    const modal = document.getElementById('modal_camara_global');
    if (!modal) {
        window._iniciandoCamara = false;
        alert("Falta el modal 'modal_camara_global' en tu index.html");
        return;
    }

    modal.style.display = 'flex';

    if (typeof Html5Qrcode === 'undefined') {
        window._iniciandoCamara = false;
        alert("⚠️ No se cargó la librería de escáner. Verifica la etiqueta script de Html5Qrcode en tu index.html.");
        cerrarCamaraGlobal();
        return;
    }

    // Limpieza preventiva si había una instancia previa
    if (window.html5QrcodeScannerGlobal) {
        try {
            if (window.html5QrcodeScannerGlobal.isScanning) {
                await window.html5QrcodeScannerGlobal.stop();
            }
            window.html5QrcodeScannerGlobal.clear();
        } catch (e) {}
        window.html5QrcodeScannerGlobal = null;
    }

    try {
        window.html5QrcodeScannerGlobal = new Html5Qrcode("lector_camara_global");

        const config = {
            fps: 15,
            qrbox: { width: 250, height: 160 },
            aspectRatio: 1.0
        };

        const onScanSuccess = (decodedText) => {
            if (navigator.vibrate) navigator.vibrate([50, 50]);

            if (inputDestinoEscaneo) {
                inputDestinoEscaneo.value = decodedText;
                inputDestinoEscaneo.dispatchEvent(new Event('input', { bubbles: true }));
                inputDestinoEscaneo.dispatchEvent(new Event('change', { bubbles: true }));

                // Aquí está la simulación del ENTER intacta
                const enterEv = new KeyboardEvent('keydown', { key: 'Enter', keyCode: 13, bubbles: true });
                inputDestinoEscaneo.dispatchEvent(enterEv);
            }

            cerrarCamaraGlobal();
        };

        // 🚀 AQUÍ VA LA VERIFICACIÓN: Revisa si hay cámaras físicas en el equipo
        const camerasDisponibles = await Html5Qrcode.getCameras().catch(() => []);
        
        if (!camerasDisponibles || camerasDisponibles.length === 0) {
            alert("📷 Este dispositivo no tiene ninguna cámara o webcam conectada.");
            cerrarCamaraGlobal();
            return; // Detiene la función aquí para no lanzar el error rojo en consola
        }

        // 1. Intenta cámara trasera (celulares/tablets) con cadena válida
        try {
            await window.html5QrcodeScannerGlobal.start(
                { facingMode: "environment" },
                config,
                onScanSuccess,
                () => {}
            );
        } catch (errTrasera) {
            // 2. Si estás en PC/Laptop (Live Server), cambia automáticamente a la primera webcam encontrada
            await window.html5QrcodeScannerGlobal.start(
                camerasDisponibles[0].id, 
                config,
                onScanSuccess,
                () => {}
            );
        }
    } catch (err) {
        console.error("❌ Error al encender la cámara:", err);
        alert("No se pudo iniciar la cámara: Asegúrate de permitir el acceso en el candado de la URL.\n\nDetalle: " + (err?.message || err));
        cerrarCamaraGlobal();
    } finally {
        window._iniciandoCamara = false;
    }
}

// 🛑 CERRAR MODAL Y DETENER TRANSMISIÓN
window.cerrarCamaraGlobal = async function() {
    window._iniciandoCamara = false;
    const modal = document.getElementById('modal_camara_global');
    if (modal) modal.style.display = 'none';

    if (window.html5QrcodeScannerGlobal) {
        try {
            if (window.html5QrcodeScannerGlobal.isScanning) {
                await window.html5QrcodeScannerGlobal.stop();
            }
        } catch (errStop) {}

        try {
            window.html5QrcodeScannerGlobal.clear();
        } catch (e) {}

        window.html5QrcodeScannerGlobal = null;
    }
};
// Iniciar al cargar
if (document.readyState === "loading") {
    document.addEventListener('DOMContentLoaded', inicializarEscaneoTactil);
} else {
    inicializarEscaneoTactil();
}
// 📸 Asignación universal de cámara por doble clic
// 📸 Asignación universal de cámara por doble clic (Con Delegación de Eventos)
window.vincularCamarasGlobales = function() {
    // Si ya existe el listener maestro, evitamos duplicarlo
    if (window._delegacionCamaraActiva) return;
    window._delegacionCamaraActiva = true;

    const inputsDeEscaneo = [
        'v_cod',        // Ventas principal
        'i_b_cod',      // Buscador de Inventario 
        'c_cod',        // Compras 
        'prov_cod',     // Proveedores
        'buscar_inv',     // Inventario
        'kardex_buscar',     // Kardex
        'k_cod',        // Código del Kit
        'k_comp_cod',    // Código componentes Kit
        'np_codigo'    // Producto Nuevo
    ];

    // Escucha en todo el documento: inmune a innerHTML o re-renderizados
    document.addEventListener('dblclick', function(e) {
        let inputTarget = e.target;
        if (inputTarget && inputsDeEscaneo.includes(inputTarget.id)) {
            e.preventDefault();
            if (typeof abrirCamaraGlobal === 'function') {
                abrirCamaraGlobal(inputTarget);
            } else {
                console.warn("⚠️ La función abrirCamaraGlobal no está definida.");
            }
        }
    });
};

// Se ejecuta de inmediato para dejar el escudo listo
window.vincularCamarasGlobales();

setTimeout(() => {
    if (typeof vincularCamarasGlobales === 'function') vincularCamarasGlobales();
}, 1500);
window.cazarZombiesOffline = function() {
    if (typeof pb === 'undefined' || !navigator.onLine) return;
    
    let pendientes = JSON.parse(localStorage.getItem('pos_zombies_pausadas') || '[]');
    if (pendientes.length === 0) return;

    console.log(`🧟 Cazando ${pendientes.length} tickets zombies pendientes...`);
    
    pendientes.forEach(idZombie => {
        pb.collection("pausadas").delete(idZombie, { requestKey: null })
          .then(() => {
              // Si lo logra matar, lo quita de la lista
              let actualizados = JSON.parse(localStorage.getItem('pos_zombies_pausadas') || '[]');
              actualizados = actualizados.filter(id => id !== idZombie);
              localStorage.setItem('pos_zombies_pausadas', JSON.stringify(actualizados));
          })
          .catch(() => {
              // Si da error 404, significa que ya no existe, también lo quitamos
              let actualizados = JSON.parse(localStorage.getItem('pos_zombies_pausadas') || '[]');
              actualizados = actualizados.filter(id => id !== idZombie);
              localStorage.setItem('pos_zombies_pausadas', JSON.stringify(actualizados));
          });
    });
};

// Se ejecuta cada vez que el internet regrese
window.addEventListener('online', cazarZombiesOffline);
// Y también al arrancar el sistema por si se quedó alguno de ayer
setTimeout(cazarZombiesOffline, 3000);
// ====================================================================
// ➕ CONTROL DE ALTA DE PRODUCTO MANUAL
// ====================================================================
window.abrirModalNuevoProducto = function() {
    document.getElementById('formNuevoProducto').reset();
    const aviso = document.getElementById('np_aviso_duplicado');
    const inpCod = document.getElementById('np_codigo');
    const inpReal = document.getElementById('np_costo_real');
    if (aviso) { aviso.style.display = 'none'; aviso.innerText = ''; }
    if (inpCod) inpCod.style.borderColor = '#ced4da';
    if (inpReal) inpReal.value = '0.00';

    const modal = document.getElementById('modalNuevoProductoManual');
    if (modal) {
        modal.style.display = 'flex';
        setTimeout(() => document.getElementById('np_codigo').focus(), 100);
    }
};

// 1. Aviso inmediato si el código ya existe en inventario
window.validarCodigoNuevoProducto = function() {
    const inpCod = document.getElementById('np_codigo');
    const aviso = document.getElementById('np_aviso_duplicado');
    if (!inpCod || !aviso) return;

    const cod = inpCod.value.trim();
    if (cod && typeof inv !== 'undefined' && inv[cod]) {
        aviso.innerText = `⚠️ Este código ya existe: "${inv[cod].nom || 'Sin nombre'}"`;
        aviso.style.display = 'block';
        inpCod.style.borderColor = '#dc3545';
    } else {
        aviso.style.display = 'none';
        aviso.innerText = '';
        inpCod.style.borderColor = '#ced4da';
    }
};

// 2. Calcula Costo Real (Base + IVA/ISR) y P. Venta desde % Ganancia
window.calcNuevoProdDesdeCosto = function() {
    const costoBase = parseFloat(document.getElementById('np_costo').value) || 0;
    const iva = parseFloat(document.getElementById('np_iva').value) || 0;
    const ganancia = parseFloat(document.getElementById('np_ganancia').value) || 0;

    const costoReal = costoBase * (1 + (iva / 100));
    const inpReal = document.getElementById('np_costo_real');
    if (inpReal) inpReal.value = costoReal.toFixed(2);

    if (costoReal > 0) {
        const pVenta = costoReal * (1 + (ganancia / 100));
        document.getElementById('np_venta').value = pVenta.toFixed(2);
    }
};

// 3. Calcula % Ganancia al escribir directamente el P. Venta
window.calcNuevoProdDesdeVenta = function() {
    const costoBase = parseFloat(document.getElementById('np_costo').value) || 0;
    const iva = parseFloat(document.getElementById('np_iva').value) || 0;
    const costoReal = costoBase * (1 + (iva / 100));
    const pVenta = parseFloat(document.getElementById('np_venta').value) || 0;

    const inpReal = document.getElementById('np_costo_real');
    if (inpReal) inpReal.value = costoReal.toFixed(2);

    if (costoReal > 0 && pVenta > 0) {
        const ganancia = ((pVenta - costoReal) / costoReal) * 100;
        document.getElementById('np_ganancia').value = ganancia.toFixed(2);
    } else {
        document.getElementById('np_ganancia').value = '0';
    }
};

// ⌨️ SALTO CON ENTER EN MODAL DE NUEVO PRODUCTO
(function configurarEnterNuevoProducto() {
    const form = document.getElementById('formNuevoProducto');
    if (!form) return;

    const ordenCampos = [
        'np_codigo', 'np_depto', 'np_nombre', 'np_tipo',
        'np_costo', 'np_iva', 'np_ganancia', 'np_venta',
        'np_pm', 'np_md', 'np_pm2', 'np_md2',
        'np_jefe', 'np_stock'
    ];

    form.addEventListener('keydown', function(e) {
        if (e.key !== 'Enter') return;

        const actual = document.activeElement;
        const idx = ordenCampos.indexOf(actual.id);
        if (idx === -1) return;

        e.preventDefault(); // Evita que se envíe el formulario antes de tiempo

        if (idx < ordenCampos.length - 1) {
            const siguiente = document.getElementById(ordenCampos[idx + 1]);
            if (siguiente) {
                siguiente.focus();
                if (typeof siguiente.select === 'function') siguiente.select();
            }
        } else {
            // Si está en el último campo (np_stock), guarda el producto
            form.requestSubmit();
        }
    });
})();
window.cerrarModalNuevoProducto = function() {
    const modal = document.getElementById('modalNuevoProductoManual');
    if (modal) modal.style.display = 'none';
};

window.guardarNuevoProductoManual = async function(e) {
    e.preventDefault();
    
    const codigo = document.getElementById('np_codigo').value.trim();
    const nombre = document.getElementById('np_nombre').value.trim();
    const depto = document.getElementById('np_depto').value.trim() || 'General';
    const tipo = document.getElementById('np_tipo').value;
    
    const costo = parseFloat(document.getElementById('np_costo').value) || 0;
    const iva = parseFloat(document.getElementById('np_iva').value) || 0;
    const ganancia = parseFloat(document.getElementById('np_ganancia').value) || 0;
    const venta = parseFloat(document.getElementById('np_venta').value) || 0;
    
    const pm = parseFloat(document.getElementById('np_pm').value) || 0;
    const md = parseFloat(document.getElementById('np_md').value) || 10; // Default de tu edit
    const pm2 = parseFloat(document.getElementById('np_pm2').value) || 0;
    const md2 = parseFloat(document.getElementById('np_md2').value) || 24; // Default de tu edit

    const jefe = document.getElementById('np_jefe').value.trim();
    const stockInicial = parseFloat(document.getElementById('np_stock').value) || 0;

    let sucursal = localStorage.getItem('pos_sucursal_activa') || 'San Martin';
    if (typeof sucursalActual !== 'undefined') sucursal = sucursalActual;
    
    let negocioId = localStorage.getItem('pos_negocio_id_saas');
    if (typeof pb !== 'undefined' && pb.authStore && pb.authStore.model) {
        negocioId = pb.authStore.model.negocio_id || negocioId;
    }

    if (!codigo || !nombre) {
        alert("❌ El código y el nombre son obligatorios.");
        return;
    }

    if (window.inv && window.inv[codigo]) {
        if (!confirm(`El código [${codigo}] ya existe como "${window.inv[codigo].nom || window.inv[codigo].nombre}". ¿Deseas sobreescribirlo?`)) return;
    }

    // Validaciones del Código Maestro idénticas a tu edición
    if (jefe && (!window.inv || !window.inv[jefe])) {
        alert(`❌ El Código Maestro "${jefe}" no existe en el inventario.`);
        return;
    }
    if (jefe === codigo) {
        alert("❌ Un producto no puede ser maestro de sí mismo.");
        return;
    }

    // Cálculo del % Ganancia si se deja en 0
    let gananciaFinal = ganancia;
    if (ganancia === 0 && venta > costo && costo > 0) {
        gananciaFinal = parseFloat((((venta - costo) / costo) * 100).toFixed(2));
    } else if (ganancia === 0 && venta > 0 && costo === 0) {
        gananciaFinal = 100;
    }

    // 1. Objeto exacto a tu JSON de éxito
    const nuevoProducto = {
        can: stockInicial,
        cod: codigo,
        codigo: codigo,
        comp: [],
        cos: costo,
        cos_promedio: costo,
        dep: depto,
        departamento: depto,
        gan: gananciaFinal,
        id: codigo,
        inv_sucursales: { [sucursal]: stockInicial },
        iva: iva,
        md: md,
        md2: md2,
        negocio_id: negocioId,
        nom: nombre,
        nombre: nombre,
        pm: pm || venta, // Si dejan mayoreo vacío, toma precio normal
        pm2: pm2,
        pv: venta,
        sold_without_stock: {},
        stock: { [sucursal]: stockInicial },
        sync_pendiente: true,
        tipo: tipo,
        updatedAt: Date.now(),
        ventas_mes_actual: 0,
        ventas_mes_anterior: 0
    };

    if (jefe) nuevoProducto.grupo = jefe; // Asigna el grupo si hay jefe

    // 2. Guardado en Memoria y LocalStorage
    if (!window.inv) window.inv = {};
    window.inv[codigo] = nuevoProducto;
    try { localStorage.setItem("pos_precision_v6", JSON.stringify(window.inv)); } catch(err) {}

    // 3. Guardado en Disco Local (Dexie)
    const tabla = window.dbLocal?.inventario || window.dbLocal?.productos;
    if (tabla) {
        await tabla.put(nuevoProducto).catch(err => console.warn("Dexie Error:", err));
    }

    // 4. ☁️ Guardado en PocketBase
    if (typeof pb !== 'undefined' && navigator.onLine) {
        try {
            const payloadPocketBase = {
                doc_id: String(codigo),
                negocio_id: negocioId,
                data: nuevoProducto
            };
            
            // requestKey: null evita que PocketBase cancele solicitudes rápidas
            await pb.collection('inventario').create(payloadPocketBase, { requestKey: null });
            
            // Si subió bien, quitamos la bandera, y re-guardamos en local
            nuevoProducto.sync_pendiente = false;
            window.inv[codigo] = nuevoProducto;
            try { localStorage.setItem("pos_precision_v6", JSON.stringify(window.inv)); } catch(err) {}
            if (tabla) await tabla.put(nuevoProducto).catch(()=>{});
            
        } catch (errNube) {
            console.warn("Se guardó en local. Queda pendiente para Sincronizador Fantasma:", errNube);
        }
    }

    // 5. Registro en Kardex (Idéntico a tu lógica de edición)
    if (typeof registrarEnKardex === 'function') {
        registrarEnKardex(codigo, nombre, "ALTA MANUAL", 0, venta, costo, stockInicial, stockInicial);
    }

    // 6. Limpieza visual
    window.cerrarModalNuevoProducto();
    if (typeof renderI === 'function') renderI();
    if (typeof renderTablaInventario === 'function') renderTablaInventario();
    if (typeof filtrarInventario === 'function') filtrarInventario();
    
    document.getElementById('formNuevoProducto').reset();
    alert("✅ Producto guardado con éxito");
};

// ====================================================================
// 📦 NUEVO GESTOR VISUAL DEL CATÁLOGO BASE
// ====================================================================

// 1. Abre el panel e identifica si se necesita pedir el PIN
window.gestionarCatalogoBase = function() {
    const modal = document.getElementById('modalCatalogoBase');
    const bloquePin = document.getElementById('bloquePinCatalogo');
    const inputPin = document.getElementById('pin_admin_catalogo');
    const usuarioActivo = sessionStorage.getItem("pos_cajero_activo") || "Vendedor";
    
    if (modal) {
        modal.style.display = 'flex';
        inputPin.value = ''; // Limpiamos pines anteriores
        
        if (usuarioActivo !== "Admin") {
            bloquePin.style.display = 'block';
            setTimeout(() => inputPin.focus(), 100);
        } else {
            bloquePin.style.display = 'none';
        }
    }
};

window.cerrarModalCatalogo = function() {
    const modal = document.getElementById('modalCatalogoBase');
    if (modal) modal.style.display = 'none';
};

// 2. Ejecuta la acción que el usuario seleccionó en las tarjetas
window.ejecutarAccionCatalogo = async function(accion) {
    const usuarioActivo = sessionStorage.getItem("pos_cajero_activo") || "Vendedor";
    
    // Verificación de PIN si no es Admin
    if (usuarioActivo !== "Admin") {
        let pinIngresado = document.getElementById('pin_admin_catalogo').value;
        let pinCorrecto = (window.usuariosData && window.usuariosData["Admin"]) ? window.usuariosData["Admin"].pin : "12345";
        
        if (!pinIngresado || pinIngresado !== pinCorrecto) {
            alert("❌ PIN de Administrador incorrecto.");
            document.getElementById('pin_admin_catalogo').focus();
            return;
        }
    }

    let negocioActual = localStorage.getItem('pos_negocio_id_saas');
    window.cerrarModalCatalogo();

    // ==========================================
    // OPCIÓN A: CARGAR EL CATÁLOGO
    // ==========================================
    if (accion === 'cargar') {
        try {
            let resp = await fetch('./catalogo_base.json?v=' + Date.now());
            if (!resp.ok) throw new Error("No se localizó catalogo_base.json en la raíz.");
            
            let catalogoSugerido = await resp.json();
            let agregados = 0;

            if (!window.inv) window.inv = {};

            Object.keys(catalogoSugerido).forEach(codigo => {
                if (!window.inv[codigo]) {
                    let prod = { ...catalogoSugerido[codigo] };
                    prod.negocio_id = negocioActual;
                    prod.can = 0;
                    prod.stock = {};
                    prod.inv_sucursales = {};
                    prod.ventas_mes_actual = 0;
                    prod.ventas_mes_anterior = 0;
                    delete prod.sync_pendiente;
                    
                    window.inv[codigo] = prod;
                    agregados++;
                }
            });

            try { localStorage.setItem("pos_precision_v6", JSON.stringify(window.inv)); } catch(e) {}
            const tabla = window.dbLocal?.inventario || window.dbLocal?.productos;
            if (tabla) await tabla.bulkPut(Object.values(window.inv)).catch(console.warn);

            if (typeof pb !== 'undefined' && navigator.onLine) {
                try {
                    let rec = await pb.collection('config').getFirstListItem(`doc_id="catalogo_base_preferencia" && negocio_id="${negocioActual}"`, { requestKey: null }).catch(() => null);
                    if (rec) {
                        await pb.collection('config').update(rec.id, { data: { activado: true } }, { requestKey: null });
                    } else {
                        await pb.collection('config').create({ doc_id: 'catalogo_base_preferencia', data: { activado: true }, negocio_id: negocioActual }, { requestKey: null });
                    }
                } catch(ePref) {}
            }
            localStorage.setItem('pos_usa_catalogo_base', 'si');

            if (typeof renderI === 'function') renderI();
            if (typeof filtrarInventario === 'function') filtrarInventario();
            
            alert(`✅ Catálogo cargado. Se incorporaron ${agregados} productos listos para usar.`);
            if (typeof subirCatalogoFondo === 'function') subirCatalogoFondo(catalogoSugerido);

        } catch (err) {
            alert("Error al cargar el catálogo: " + err.message);
        }
    } 
    // ==========================================
    // OPCIÓN B: LIMPIAR EL CATÁLOGO
    // ==========================================
    else if (accion === 'limpiar') {
        const confirmarDoble = confirm("⚠️ ¿Estás seguro de querer borrar todos los productos en stock 0?\n\nTu inventario con existencias no se verá afectado.");
        if (!confirmarDoble) return;

        let conservados = {};
        let eliminados = 0;
        let codigosAEliminar = [];

        Object.keys(window.inv || {}).forEach(codigo => {
            let prod = window.inv[codigo];
            let tieneStock = (prod.can && prod.can > 0) || 
                             (prod.stock && Object.values(prod.stock).some(v => v > 0));
            
            if (tieneStock || prod.ventas_mes_actual > 0 || prod.sync_pendiente) {
                conservados[codigo] = prod;
            } else {
                eliminados++;
                codigosAEliminar.push(codigo);
            }
        });

        window.inv = conservados;
        try { localStorage.setItem("pos_precision_v6", JSON.stringify(window.inv)); } catch(e) {}

        const tabla = window.dbLocal?.inventario || window.dbLocal?.productos;
        if (tabla) {
            await tabla.clear();
            await tabla.bulkPut(Object.values(conservados)).catch(console.warn);
        }

        if (typeof pb !== 'undefined' && navigator.onLine) {
            try {
                let rec = await pb.collection('config').getFirstListItem(`doc_id="catalogo_base_preferencia" && negocio_id="${negocioActual}"`, { requestKey: null }).catch(() => null);
                if (rec) {
                    await pb.collection('config').update(rec.id, { data: { activado: false } }, { requestKey: null });
                } else {
                    await pb.collection('config').create({ doc_id: 'catalogo_base_preferencia', data: { activado: false }, negocio_id: negocioActual }, { requestKey: null });
                }
                
                if (typeof limpiarCatalogoNube === 'function') limpiarCatalogoNube(codigosAEliminar);
            } catch(ePref) {}
        }
        localStorage.setItem('pos_usa_catalogo_base', 'no');

        if (typeof renderI === 'function') renderI();
        if (typeof filtrarInventario === 'function') filtrarInventario();
        alert(`🧹 Limpieza completada. Se retiraron ${eliminados} productos vacíos.`);
    }
};
// ====================================================================
// 📍 ADVERTENCIA DE SUCURSAL: BLOQUEAR "MATRIZ"
// ====================================================================

// ====================================================================
// 📍 ADVERTENCIA DE SUCURSAL: BLOQUEAR "MATRIZ" O SESIÓN VACÍA
// ====================================================================

async function verificarSucursalMatriz() {
    let sucursalActual = localStorage.getItem('pos_sucursal_nombre');
    
    // Dejamos pasar SOLO si el usuario tiene una sucursal y NO es "matriz"
    if (sucursalActual && sucursalActual.trim().toLowerCase() !== 'matriz') {
        return; 
    }

    // Si llegamos aquí, es porque está en 'Matriz' o en null (primera vez/incógnito)
    let negocioId = localStorage.getItem('pos_negocio_id_saas');
    if (!negocioId || typeof pb === 'undefined') return;

    try {
        let listaSucursales = await pb.collection('sucursales').getFullList({
            filter: `negocio_id="${negocioId}" && nombre != "Matriz"`,
            requestKey: null
        });

        let select = document.getElementById('select_sucursal_onboarding');
        if (!select) return;
        
        select.innerHTML = '<option value="">-- Elige tu sucursal real --</option>';
        
        if (listaSucursales.length > 0) {
            listaSucursales.forEach(suc => {
                select.innerHTML += `<option value="${suc.id}">${suc.nombre}</option>`;
            });
        } else {
            select.innerHTML = '<option value="">⚠️ No tienes otras sucursales creadas</option>';
        }

        document.getElementById('modal_elegir_sucursal').style.display = 'flex';
        
    } catch (error) {
        console.error("Error al cargar sucursales reales:", error);
    }
}

function guardarSeleccionSucursal() {
    let select = document.getElementById('select_sucursal_onboarding');
    let sucursalId = select.value;
    let sucursalNombre = select.options[select.selectedIndex].text;

    if (!sucursalId) {
        alert("⚠️ Por favor, selecciona una sucursal válida de la lista.");
        return;
    }

    // Anclamos el dispositivo a la sucursal elegida y pisamos "Matriz"
    localStorage.setItem('pos_sucursal_activa', sucursalId);
    localStorage.setItem('pos_sucursal_nombre', sucursalNombre);

    document.getElementById('modal_elegir_sucursal').style.display = 'none';
    window.location.reload(); // Recarga limpia para aplicar la sucursal correcta a todo el sistema
}
window.guardarSeleccionSucursal = guardarSeleccionSucursal;
// ====================================================================
// 🖱️ HABILITAR SCROLL HORIZONTAL CON RUEDA DEL RATÓN EN PC
// ====================================================================

document.addEventListener('DOMContentLoaded', () => {
    // Seleccionamos ambos menús: los filtros y las pestañas superiores
    const carruseles = document.querySelectorAll('.scroll-limpio, .tab.no-print');

    carruseles.forEach(carrusel => {
        carrusel.addEventListener('wheel', (evento) => {
            // Previene que la página baje si el carrusel aún puede moverse a los lados
            if (evento.deltaY !== 0) {
                evento.preventDefault(); 
                // Convierte el giro de la rueda en movimiento horizontal
                carrusel.scrollLeft += evento.deltaY * 1.5; // El 1.5 acelera un poco el deslizamiento
            }
        }, { passive: false }); // 'passive: false' es necesario para que preventDefault funcione
    });
});
// ====================================================================
// 🖱️ MOTOR DEL CARRUSEL Y FLECHAS TÁCTILES
// ====================================================================

document.addEventListener('DOMContentLoaded', () => {
    const wrappers = document.querySelectorAll('.carrusel-wrapper');
    
    wrappers.forEach(wrapper => {
        const carrusel = wrapper.querySelector('.carrusel-movil');
        const flechaIzq = wrapper.querySelector('.flecha-izq');
        const flechaDer = wrapper.querySelector('.flecha-der');
        
        if(!carrusel || !flechaIzq || !flechaDer) return;

        function evaluarFlechas() {
            const maxScroll = carrusel.scrollWidth - carrusel.clientWidth;
            // Si ya no estás en el tope izquierdo (con margen de 5px), activa flecha izquierda
            flechaIzq.classList.toggle('puede-mover', carrusel.scrollLeft > 5);
            // Si no has chocado con el tope derecho, activa flecha derecha
            flechaDer.classList.toggle('puede-mover', carrusel.scrollLeft < maxScroll - 5);
        }

        // Detecta el toque en la pantalla
        carrusel.addEventListener('touchstart', () => {
            wrapper.classList.add('activo');
            evaluarFlechas();
            
            // Oculta las flechas tras 3 segundos de inactividad
            clearTimeout(wrapper.timerActivo);
            wrapper.timerActivo = setTimeout(() => {
                wrapper.classList.remove('activo');
            }, 3000);
        }, {passive: true});

        carrusel.addEventListener('scroll', evaluarFlechas);
        window.addEventListener('resize', evaluarFlechas);
    });
});

window.moverCarrusel = function(boton, direccion) {
    const carrusel = boton.parentElement.querySelector('.carrusel-movil');
    carrusel.scrollBy({ left: direccion * 150, behavior: 'smooth' });
};
// ====================================================================
// 🔄 APAGAR MAYOREO AUTOMÁTICAMENTE AL TERMINAR VENTA
// ====================================================================
window.apagarMayoreo = function() {
    forceWholesale = false; 
    let st = document.getElementById('v_mayoreo_status'); 
    if(st) { 
        st.innerText = "MAYOREO: DESACTIVADO"; 
        st.style.background = "#444"; 
        st.style.color = "#bbb"; 
    }
};
// =========================================================
// 🌐 SINCRONIZADOR AUTOMÁTICO DE RECONEXIÓN (OFFLINE -> NUBE)
// =========================================================
window.addEventListener('online', async () => {
    console.log("🌐 Internet recuperado. Empujando pausas locales a la nube...");
    if (typeof pb === 'undefined') return;

    let zombiesVentas = JSON.parse(localStorage.getItem('pos_zombies_pausadas') || '[]');

   // 1. Sincronizar SOLO ventas pausadas pendientes hacia PocketBase (con control de hora)
let negIdSync = (typeof pb !== 'undefined' && pb.authStore && (pb.authStore.record?.negocio_id || pb.authStore.model?.negocio_id))
                || (typeof negocio_id !== 'undefined' ? negocio_id : '')
                || localStorage.getItem('pos_negocio_id_saas') || '';

let idsParaBorrarLocal = [];

for (let i = 0; i < pausadas.length; i++) {
    let p = pausadas[i];
    if (!p || !p.id) continue;
    let idTarget = String(p.id);

    // 🚫 1. Si está marcada para morir, NO la resucites
    if (zombiesVentas.includes(idTarget) || p.nom === "FANTASMA") continue;

    // 🛑 2. CLAVE: Si ya está sincronizada, NO la vuelvas a subir
    if (!p.sync_pendiente) continue;

    let horaLocal = Number(p.updatedAt || 0);
    let payload = {
        id: idTarget,
        doc_id: idTarget,
        negocio_id: negIdSync,
        data: { ...p, sync_pendiente: false, en_nube: true }
    };

    try {
        // Revisamos qué hay en la nube antes de pisar
        let regNube = await pb.collection("pausadas").getOne(idTarget, { requestKey: null });
        let horaNube = Number(regNube?.data?.updatedAt || new Date(regNube.updated).getTime() || 0);

        if (horaLocal >= horaNube) {
            await pb.collection("pausadas").update(idTarget, payload, { requestKey: null });
            p.sync_pendiente = false;
            p.en_nube = true;
        } else {
            // La nube tiene una versión más reciente: nos quedamos con la de la nube
            pausadas[i] = { ...regNube.data, id: idTarget, doc_id: idTarget, sync_pendiente: false, en_nube: true };
        }
    } catch (e) {
        if (e.status === 404) {
            if (p.en_nube) {
                // Ya existía en la nube y desapareció = otro dispositivo la cobró o borró. NO resucitar.
                idsParaBorrarLocal.push(idTarget);
            } else {
                // Es una pausa creada 100% offline por primera vez -> crearla en la nube
                try {
                    await pb.collection("pausadas").create(payload, { requestKey: null });
                    p.sync_pendiente = false;
                    p.en_nube = true;
                } catch (errCreate) {
                    console.warn("⚠️ No se pudo crear pausada pendiente:", errCreate);
                }
            }
        }
    }
}

// Limpiamos localmente las que otro equipo ya había cobrado/eliminado
if (idsParaBorrarLocal.length > 0) {
    pausadas = pausadas.filter(p => !idsParaBorrarLocal.includes(String(p.id)));
    if (window.dbLocal && dbLocal.pausadas) {
        idsParaBorrarLocal.forEach(id => dbLocal.pausadas.delete(id).catch(() => {}));
    }
}

localStorage.setItem("pos_pausadas_v6", JSON.stringify(pausadas));


    // 2. Sincronizar COMPRAS pausadas hacia PocketBase (misma protección)
    let zombiesCompras = JSON.parse(localStorage.getItem('pos_zombies_compras_pausadas') || '[]');
    for (let cp of comprasPausadas) {
        if (!cp || !cp.id) continue;
        let idTarget = String(cp.id);
        
        if (zombiesCompras.includes(idTarget)) continue;

        try {
            await pb.collection("compras_pausadas").update(idTarget, { doc_id: idTarget, data: cp }, { requestKey: null });
        } catch (e) {
            pb.collection("compras_pausadas").create({ id: idTarget, doc_id: idTarget, data: cp }, { requestKey: null }).catch(() => {});
        }
    }
});
window.eliminarItemC = function(i) {
    // 1. Borramos el artículo de la lista
    carC.splice(i, 1);
    
    // 2. Ajustamos el foco visual (tu código original)
    if (typeof focusCompraIndex !== 'undefined') {
        focusCompraIndex = Math.max(0, Math.min(focusCompraIndex, carC.length - 1));
    }

    // ✨ 3. LA NUEVA MAGIA: Si el carrito queda en ceros, destruimos la pausa activa
    if (carC.length === 0) {
        if (typeof window.eliminarCompraPausadaActual === 'function') {
            window.eliminarCompraPausadaActual();
        }
        let inputProv = document.getElementById('c_proveedor');
        if (inputProv) inputProv.value = '';
    }

    // 4. Actualizamos la pantalla
    if (typeof renderC === 'function') renderC();
};
window.abrirModalLegal = function(e) {
    if (e && e.preventDefault) e.preventDefault();
    if (e && e.stopPropagation) e.stopPropagation();

    const modal = document.getElementById('modalLegal');
    if (!modal) return;

    // Garantiza que el modal esté en el <body> para superar cualquier capa o modal previo
    if (modal.parentElement !== document.body) {
        document.body.appendChild(modal);
    }

    modal.style.position = 'fixed';
    modal.style.inset = '0';
    modal.style.width = '100vw';
    modal.style.height = '100vh';
    modal.style.zIndex = '2147483647';
    modal.style.display = 'flex';
};

window.cerrarModalLegal = function() {
    const modal = document.getElementById('modalLegal');
    if (modal) modal.style.display = 'none';
};

// ======================================================================
// 📦 RESUMEN DIARIO DE KARDEX (CONSOLIDADOR + CONSULTA RÁPIDA)
// ======================================================================

window.consolidarResumenKardexDia = async function(fechaObjetivo, sucursalObjetivo) {
    if (typeof pb === 'undefined' || !navigator.onLine) return null;
    const miNegocioId = (pb.authStore && pb.authStore.model && pb.authStore.model.negocio_id)
        ? pb.authStore.model.negocio_id
        : localStorage.getItem('pos_negocio_id_saas');
    if (!miNegocioId || !fechaObjetivo || !sucursalObjetivo) return null;

    const docId = `${fechaObjetivo}_${sucursalObjetivo}`;

    // 1. Descargar solo los movimientos de ese día y negocio
    const movsDia = await pb.collection('kardex').getFullList({
        filter: `negocio_id = "${miNegocioId}" && data.fecha = "${fechaObjetivo}"`,
        sort: 'created',
        requestKey: null
    });

    // Filtrar por sucursal y ordenar cronológicamente por timestamp_ms
    const movsSuc = movsDia
        .map(r => r.data || r)
        .filter(m => String(m.sucursal || '') === String(sucursalObjetivo))
        .sort((a, b) => (a.timestamp_ms || 0) - (b.timestamp_ms || 0));

    const productos = {};

    for (const m of movsSuc) {
        const cod = String(m.codigo || '').trim();
        if (!cod) continue;

        const cant = parseFloat(m.cantidad) || 0;
        const tipo = String(m.tipo || '').toUpperCase();

        if (!productos[cod]) {
            productos[cod] = {
                nom: m.nombre || 'Producto',
                inicial: parseFloat(m.stock_antes) || 0,
                entradas: 0,
                ventas: 0,
                otros: 0,
                final: parseFloat(m.stock_despues) || 0,
                movs: 0
            };
        }

        const p = productos[cod];
        if (tipo === 'VENTA') {
            p.ventas = parseFloat((p.ventas + Math.abs(cant)).toFixed(3));
        } else if (cant > 0) {
            p.entradas = parseFloat((p.entradas + cant).toFixed(3));
        } else {
            p.otros = parseFloat((p.otros + cant).toFixed(3));
        }

        p.final = parseFloat(m.stock_despues) || p.final;
        p.movs += 1;
    }

    // 2. Guardar o actualizar el resumen único de ese día
    const existente = await pb.collection('kardex_resumenes')
        .getFirstListItem(`negocio_id = "${miNegocioId}" && doc_id = "${docId}"`, { requestKey: null })
        .catch(() => null);

    const payload = {
        negocio_id: miNegocioId,
        doc_id: docId,
        fecha: fechaObjetivo,
        sucursal: sucursalObjetivo,
        productos
    };

    if (existente) {
        await pb.collection('kardex_resumenes').update(existente.id, payload, { requestKey: null });
    } else {
        await pb.collection('kardex_resumenes').create(payload, { requestKey: null });
    }

    console.log(`📦 Resumen Kardex consolidado: ${docId} (${Object.keys(productos).length} productos)`);
    return payload;
};

// Llamar dentro de tu Consolidador Fantasma (solo procesa días cerrados que falten)
window.ejecutarConsolidadorKardex = async function(diasAtras = 7) {
    if (typeof pb === 'undefined' || !navigator.onLine) return;
    const suc = typeof sucursalActual !== 'undefined' ? sucursalActual : '';
    const miNegocioId = (pb.authStore && pb.authStore.model && pb.authStore.model.negocio_id)
        ? pb.authStore.model.negocio_id
        : localStorage.getItem('pos_negocio_id_saas');
    if (!suc || !miNegocioId) return;

    const fechasRevisar = [];
    for (let i = 1; i <= diasAtras; i++) { // Empieza en 1 = ayer (nunca congela HOY)
        const d = new Date();
        d.setDate(d.getDate() - i);
        const f = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
        fechasRevisar.push(f);
    }

    const existentes = await pb.collection('kardex_resumenes').getFullList({
        filter: `negocio_id = "${miNegocioId}" && sucursal = "${suc}" && fecha >= "${fechasRevisar[fechasRevisar.length - 1]}"`,
        fields: 'fecha',
        requestKey: null
    }).catch(() => []);

    const setExistentes = new Set(existentes.map(r => r.fecha));

    for (const fecha of fechasRevisar) {
        if (!setExistentes.has(fecha)) {
            await window.consolidarResumenKardexDia(fecha, suc);
        }
    }
};

// Consulta ultrarrápida para tu pantalla de Kardex
window.consultarKardexRapido = async function(fechaIni, fechaFin, sucursal, terminoBusqueda = '') {
    const miNegocioId = window.obtenerNegocioIdActual();
    const hoy = (typeof getFechaLocal === 'function') ? getFechaLocal() : new Date().toISOString().split('T')[0];
    const normSuc = (t) => String(t || '').toUpperCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim();
    const sucObjetivo = normSuc(sucursal);

    const filas = [];
    const fechasCubiertasPorResumen = new Set();

    // 1. Días pasados consolidados en kardex_resumenes
    if (typeof pb !== 'undefined' && navigator.onLine && fechaIni < hoy) {
        const filtrosRes = [];
        if (miNegocioId) filtrosRes.push(`negocio_id = "${String(miNegocioId).replace(/"/g, '\\"')}"`);
        if (sucursal) filtrosRes.push(`sucursal = "${String(sucursal).replace(/"/g, '\\"')}"`);
        if (fechaIni) filtrosRes.push(`fecha >= "${fechaIni}"`);
        if (fechaFin) filtrosRes.push(`fecha <= "${fechaFin < hoy ? fechaFin : hoy}"`);

        const res = await pb.collection('kardex_resumenes').getFullList({
            filter: filtrosRes.join(' && '),
            sort: '-fecha',
            requestKey: null
        }).catch(() => []);

        for (const dia of res) {
            if (dia.fecha === hoy) continue; // Hoy siempre se calcula en vivo
            const mapa = dia.productos || {};
            const llavesProd = Object.keys(mapa);
            if (llavesProd.length > 0) fechasCubiertasPorResumen.add(dia.fecha);

            for (const [cod, info] of Object.entries(mapa)) {
                filas.push({ fecha: dia.fecha, codigo: cod, ...info, esResumen: true });
            }
        }
    }

    // 2. Determinar si necesitamos traer movimientos crudos (para HOY o para días pasados sin kardex_resumenes / búsqueda puntual)
    const mapaCrudos = new Map();
    const agregarMovCrudo = (raw, desdeNube = false) => {
        const m = window.normalizarRegistroKardex(raw, desdeNube);
        if (!m || !m.fecha) return;
        if (fechaIni && m.fecha < fechaIni) return;
        if (fechaFin && m.fecha > fechaFin) return;
        if (fechasCubiertasPorResumen.has(m.fecha)) return; // Ya cubierto por resumen consolidado
        if (sucObjetivo && !sucObjetivo.includes('TODA') && normSuc(m.sucursal) !== sucObjetivo) return;

        const key = window.llaveUnicaKardex(m);
        if (!mapaCrudos.has(key)) mapaCrudos.set(key, m);
    };

    // Cargar lo que tenemos en RAM e IndexedDB
    (window.historialKardex || []).forEach(m => agregarMovCrudo(m, false));
    if (window.dbLocal && dbLocal.kardex) {
        const enDisco = await dbLocal.kardex.toArray().catch(() => []);
        enDisco.forEach(m => agregarMovCrudo(m, false));
    }

    // Descargar de PocketBase los movimientos completos de HOY (o del rango/término buscado si faltan resúmenes)
    if (typeof pb !== 'undefined' && navigator.onLine) {
        const fDesde = (fechaIni && fechaIni < hoy && fechasCubiertasPorResumen.size === 0) ? fechaIni : hoy;
        if (!fechaFin || fechaFin >= fDesde) {
            let dFin = new Date(`${(fechaFin || hoy)}T00:00:00`);
            dFin.setDate(dFin.getDate() + 2);
            const fHastaUTC = dFin.toISOString().split('T')[0];

            const partesFiltro = [];
            if (miNegocioId) partesFiltro.push(`negocio_id = "${String(miNegocioId).replace(/"/g, '\\"')}"`);
            partesFiltro.push(`created >= "${fDesde} 00:00:00"`);
            partesFiltro.push(`created <= "${fHastaUTC} 06:00:00"`);

            if (terminoBusqueda) {
                const termClave = terminoBusqueda.match(/\d+/) ? terminoBusqueda.match(/\d+/)[0] : terminoBusqueda.split(/\s+/)[0];
                if (termClave) {
                    const tEsc = String(termClave).replace(/"/g, '\\"');
                    partesFiltro.push(`data ~ "${tEsc}"`);
                }
            }

            const enNubeHoy = await pb.collection('kardex').getFullList({
                filter: partesFiltro.join(' && '),
                sort: 'created',
                requestKey: null
            }).catch(() => []);

            if (enNubeHoy.length > 0) {
                const paraGuardar = [];
                enNubeHoy.forEach(r => {
                    const norm = window.normalizarRegistroKardex(r, true);
                    if (norm) {
                        paraGuardar.push(norm);
                        agregarMovCrudo(norm, true);
                    }
                });
                if (paraGuardar.length > 0 && window.dbLocal && dbLocal.kardex) {
                    dbLocal.kardex.bulkPut(paraGuardar).catch(() => {});
                }
            }
        }
    }

    // 3. Agrupar movimientos crudos por (fecha + código) en orden cronológico ascendente
    const movsOrdenados = Array.from(mapaCrudos.values()).sort((a, b) => (a._ts || 0) - (b._ts || 0));
    const mapaPorDiaProd = new Map();

    for (const m of movsOrdenados) {
        const cod = String(m.codigo || m.cod || '').trim();
        if (!cod) continue;
        const claveGrupo = `${m.fecha}||${cod}`;
        const cant = parseFloat(m.cantidad) || 0;
        const tipo = String(m.tipo || '').toUpperCase();
        const sAntesNum = parseFloat(m.stock_antes);
        const sDespNum = parseFloat(m.stock_despues);

        if (!mapaPorDiaProd.has(claveGrupo)) {
            mapaPorDiaProd.set(claveGrupo, {
                fecha: m.fecha,
                codigo: cod,
                nom: m.nombre || (typeof inv !== 'undefined' && inv[cod]?.nom) || 'Producto',
                inicial: !isNaN(sAntesNum) ? sAntesNum : 0,
                entradas: 0,
                ventas: 0,
                otros: 0,
                final: !isNaN(sDespNum) ? sDespNum : 0,
                movs: 0,
                esResumen: m.fecha !== hoy
            });
        }

        const p = mapaPorDiaProd.get(claveGrupo);
        if (tipo === 'VENTA') p.ventas = parseFloat((p.ventas + Math.abs(cant)).toFixed(3));
        else if (cant > 0) p.entradas = parseFloat((p.entradas + cant).toFixed(3));
        else p.otros = parseFloat((p.otros + cant).toFixed(3));

        if (!isNaN(sDespNum)) {
            p.final = sDespNum; // Respeta correctamente cuando stock_despues es 0
        }
        p.movs += 1;
    }

    filas.unshift(...Array.from(mapaPorDiaProd.values()));
    return filas;
};

window.auditarCapacidadSaaS = async function() {
    console.log("🔍 Iniciando escaneo de capacidad de VENTAS en la nube...");
    const LIMITE_VENTAS = 15000; 
    
    try {
        let negocios = await pb.collection('users').getFullList({ requestKey: null });
        let abusosDetectados = [];

        for (let negocio of negocios) {
            let idNegocio = negocio.negocio_id;
            if (!idNegocio) continue;

            try {
                let ventas = await pb.collection('ventas').getList(1, 1, {
                    filter: `negocio_id='${idNegocio}'`,
                    requestKey: null
                });

                if (ventas.totalItems > LIMITE_VENTAS) {
                    abusosDetectados.push({
                        nombre: negocio.name || "Sin Nombre",
                        contacto: negocio.email || "Sin Correo",
                        total_ventas: ventas.totalItems,
                        motivo: "Exceso de transacciones en la nube"
                    });
                }
            } catch (errVentas) {
                console.warn(`⚠️ No se pudieron leer las ventas del negocio: ${idNegocio}`);
            }
        }

        if (abusosDetectados.length > 0) {
            console.table(abusosDetectados);
            alert(`⚠️ Se detectaron ${abusosDetectados.length} negocios que superan el límite de ventas. Revisa la consola.`);
        } else {
            alert("✅ Todos los clientes están operando dentro de los límites permitidos.");
        }

    } catch (error) {
        console.error("❌ Error maestro al auditar capacidad:", error);
    }
};
window.cerrarRegistro = function(e) {
    if (e && e.preventDefault) e.preventDefault();
    
    // 1. Ocultar el modal de registro
    const modalReg = document.getElementById('modalRegistro');
    if (modalReg) modalReg.style.display = 'none';

    // 2. Asegurar que la pantalla de inicio/login vuelva a verse
    const loginScreen = document.getElementById('login-screen');
    if (loginScreen) loginScreen.style.display = 'flex';
};
// --- INSTALACIÓN DIRECTA PWA CON DETECCIÓN DE INSTALADA ---
(function() {
    let eventoInstalacionPWA = null;

    function ocultarBotonPWA() {
        const btn = document.getElementById('btn_instalar_pwa');
        if (btn) btn.style.display = 'none';
        if (window.location.search.includes('instalar=1')) {
            window.history.replaceState({}, document.title, window.location.pathname);
        }
    }

    async function verificarSiYaEstaInstalada() {
        // 1. Detecta si se abrió desde el ícono instalado
        const enModoApp = window.matchMedia('(display-mode: standalone)').matches ||
                          window.matchMedia('(display-mode: window-controls-overlay)').matches ||
                          window.matchMedia('(display-mode: minimal-ui)').matches ||
                          window.matchMedia('(display-mode: fullscreen)').matches ||
                          window.navigator.standalone === true;

        if (enModoApp) {
            localStorage.setItem('pos_pwa_instalada', '1');
            return true;
        }

        // 2. Consulta nativa a Chrome / Edge si la app ya existe en el sistema
        if ('getInstalledRelatedApps' in navigator) {
            try {
                const apps = await navigator.getInstalledRelatedApps();
                if (apps && apps.length > 0) {
                    localStorage.setItem('pos_pwa_instalada', '1');
                    return true;
                }
            } catch (e) {}
        }

        // 3. Revisa si este navegador ya la instaló previamente
        if (localStorage.getItem('pos_pwa_instalada') === '1') {
            return true;
        }

        return false;
    }

    // Si Chrome dispara este evento, significa que NO está instalada (o fue desinstalada)
    window.addEventListener('beforeinstallprompt', (e) => {
        e.preventDefault();
        eventoInstalacionPWA = e;
        localStorage.removeItem('pos_pwa_instalada');
        const btn = document.getElementById('btn_instalar_pwa');
        if (btn) btn.style.display = 'block';
    });

    // Oculta y guarda registro en el instante en que termina de instalarse
    window.addEventListener('appinstalled', () => {
        eventoInstalacionPWA = null;
        localStorage.setItem('pos_pwa_instalada', '1');
        ocultarBotonPWA();
    });

    async function iniciarBotonPWA() {
        const btn = document.getElementById('btn_instalar_pwa');
        if (!btn) return;

        const yaInstalada = await verificarSiYaEstaInstalada();
        if (yaInstalada) {
            ocultarBotonPWA();
            return;
        }

        const esIOS = /iPad|iPhone|iPod/.test(navigator.userAgent) && !window.MSStream;
        const pideInstalar = new URLSearchParams(window.location.search).get('instalar') === '1';

        if (esIOS || pideInstalar) {
            btn.style.display = 'block';
            if (pideInstalar) {
                btn.style.background = '#10b981';
                btn.innerText = '⬇️ Toca aquí para completar la instalación';
            }
        }

        btn.addEventListener('click', async () => {
            if (eventoInstalacionPWA) {
                eventoInstalacionPWA.prompt();
                const resultado = await eventoInstalacionPWA.userChoice;
                if (resultado.outcome === 'accepted') {
                    localStorage.setItem('pos_pwa_instalada', '1');
                    ocultarBotonPWA();
                }
                eventoInstalacionPWA = null;
            } else if (esIOS) {
                alert('Para instalar en iPhone o iPad:\n\n1. Toca Compartir en Safari.\n2. Elige Agregar a inicio.');
            } else {
                const enlaceApp = 'https://posprogem.github.io/Punto-de-Venta/?instalar=1';
                if (navigator.clipboard) {
                    navigator.clipboard.writeText(enlaceApp).catch(() => {});
                }
                alert(
                    'Para instalar en PC o Android:\n\n' +
                    '1. Si abriste este enlace desde WhatsApp u otro navegador, abre Google Chrome y pega la direccion (ya se copio):\n' +
                    enlaceApp + '\n\n' +
                    '2. Ya dentro de Google Chrome, abre el menu (⋮) arriba a la derecha y selecciona "Instalar aplicacion".'
                );
            }
        });
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', iniciarBotonPWA);
    } else {
        iniciarBotonPWA();
    }
})();



window.addEventListener('online', () => {
    setTimeout(() => {
        if (typeof window.sincronizarProductosPendientes === 'function') {
            window.sincronizarProductosPendientes();
        }
    }, 2000);
});

// ============================================================================
// 🛡️ CIERRE OFFLINE-FIRST: SINCRONIZADORES DE COMPRAS/STOCK Y BLINDAJE VISOR
// ============================================================================

window.sincronizarComprasPendientes = async function() {
    if (window._sincronizandoComprasPend) return;
    if (!navigator.onLine || typeof pb === 'undefined') return;

    const negocioId = (pb.authStore?.isValid && pb.authStore.model?.negocio_id)
        ? pb.authStore.model.negocio_id
        : localStorage.getItem('pos_negocio_id_saas');
    if (!negocioId) return;

    window._sincronizandoComprasPend = true;
    try {
        let listaCompras = [];
        try { listaCompras = JSON.parse(localStorage.getItem("pos_compras_local") || "[]"); } catch (_) {}
        const pendientes = listaCompras.filter(c => c && c.sync_pendiente === true);
        if (pendientes.length === 0) return;

        for (const comp of pendientes) {
            try {
                const docIdComp = String(comp.doc_id || comp.id || '').trim();
                if (!docIdComp) continue;
                const docEsc = docIdComp.replace(/"/g, '\\"');

                const ex = await pb.collection("compras").getList(1, 1, {
                    filter: `negocio_id="${negocioId}" && doc_id="${docEsc}"`,
                    requestKey: null
                }).catch(() => ({ items: [] }));

                if (!ex.items || ex.items.length === 0) {
                    const { sync_pendiente, ...limpia } = comp;
                    await pb.collection("compras").create({
                        negocio_id: negocioId,
                        doc_id: docIdComp,
                        data: limpia
                    }, { requestKey: null });
                }
                comp.sync_pendiente = false;
                console.log(`☁️ Compra offline #${docIdComp} sincronizada con éxito.`);
            } catch (e) {
                console.warn("⚠️ Reintentando compra pendiente más tarde:", comp.id);
            }
        }

        try { localStorage.setItem("pos_compras_local", JSON.stringify(listaCompras)); } catch (_) {}
        if (typeof window.sincronizadorFantasma === 'function') await window.sincronizadorFantasma();
        if (typeof window.recalcularKardexCalculadoLocal === 'function') await window.recalcularKardexCalculadoLocal();
    } finally {
        window._sincronizandoComprasPend = false;
    }
};

window.sincronizarProductosPendientes = async function() {
    if (window._sincronizandoProdsPend) return;
    if (!navigator.onLine || typeof pb === 'undefined' || !window.dbLocal?.productos) return;

    const negocioId = (pb.authStore?.isValid && pb.authStore.model?.negocio_id)
        ? pb.authStore.model.negocio_id
        : localStorage.getItem('pos_negocio_id_saas');
    if (!negocioId) return;

    window._sincronizandoProdsPend = true;
    try {
        if (typeof window.recalcularKardexCalculadoLocal === 'function') {
            await window.recalcularKardexCalculadoLocal();
        }

        const todos = await dbLocal.productos.toArray().catch(() => []);
        const pendientes = todos.filter(p => p && p.stock_pendiente === true);
        if (pendientes.length === 0) return;

        for (const prod of pendientes) {
            try {
                const cod = String(prod.id || prod.cod || '').trim();
                if (!cod) continue;

                const codEsc = cod.replace(/"/g, '\\"');
                const pNube = await pb.collection('inventario').getFirstListItem(
                    `negocio_id="${negocioId}" && doc_id="${codEsc}"`,
                    { requestKey: null }
                ).catch(() => null);

                const { pb_id, sync_pendiente, stock_pendiente, ...resto } = prod;
                resto.updatedAt = Date.now();
                const dataLimpia = typeof limpiarProductoParaNube === 'function'
                    ? limpiarProductoParaNube(resto)
                    : resto;

                if (pNube) {
                    await pb.collection('inventario').update(pNube.id, {
                        negocio_id: negocioId,
                        doc_id: cod,
                        data: dataLimpia
                    }, { requestKey: null });
                    prod.pb_id = pNube.id;
                } else {
                    const creado = await pb.collection('inventario').create({
                        negocio_id: negocioId,
                        doc_id: cod,
                        data: dataLimpia
                    }, { requestKey: null });
                    prod.pb_id = creado.id;
                }

                prod.sync_pendiente = false;
                prod.stock_pendiente = false;
                if (window.inv && window.inv[cod]) {
                    window.inv[cod].sync_pendiente = false;
                    window.inv[cod].stock_pendiente = false;
                    window.inv[cod].pb_id = prod.pb_id;
                }
                await dbLocal.productos.put(prod).catch(() => {});
                console.log(`☁️ Stock offline de producto #${cod} sincronizado con PocketBase.`);
            } catch (e) {
                console.warn("⚠️ Reintentando producto pendiente más tarde:", prod.id, e);
            }
        }

        try { localStorage.setItem("pos_precision_v6", JSON.stringify(window.inv || {})); } catch (_) {}
        if (typeof renderI === 'function') renderI();
    } finally {
        window._sincronizandoProdsPend = false;
    }
};

window.devolverArticuloVisor = async function(indexDetalle, idVentaForzado) {
    if (window._devolviendoArticuloActivo) return;
    window._devolviendoArticuloActivo = true;

    const modal = document.getElementById('modalVisor');
    if (modal) modal.style.opacity = '0.5';

    try {
        const vEstatica = (typeof visorIndices !== 'undefined' && typeof currentVisorPos !== 'undefined')
            ? visorIndices[currentVisorPos]
            : null;
        if (!vEstatica) throw new Error("No hay ticket en el visor.");

        const vActual = JSON.parse(JSON.stringify(vEstatica));
        if (vActual.anulada) {
            alert("⚠️ Esta venta ya está completamente anulada.");
            return;
        }

        const detallesArray = vActual.detalles || vActual.items || [];
        const d = detallesArray[indexDetalle];
        if (!d) return;

        const canDisponible = parseFloat(d.can || 0);
        if (canDisponible <= 0) {
            alert("⚠️ Este artículo ya fue devuelto en su totalidad.");
            return;
        }

        const c = parseFloat(prompt(`Devolver "${d.nom}" (Max: ${canDisponible}):`, String(canDisponible)));
        if (isNaN(c) || c <= 0) return;
        if (c > canDisponible) {
            alert(`⚠️ No puedes devolver más de ${canDisponible}.`);
            return;
        }

        const precioUnitario = d.subtotal && canDisponible > 0 ? (d.subtotal / canDisponible) : (parseFloat(d.pv) || 0);
        const m = parseFloat((c * precioUnitario).toFixed(2));
        if (!confirm(`¿Confirmas la devolución de ${c} ud(s) por $${m.toFixed(2)}?`)) return;

        const ahoraMs = Date.now();
        const esOffline = !navigator.onLine;
        const negocioId = pb?.authStore?.model?.negocio_id || localStorage.getItem('pos_negocio_id_saas') || '';
        const cajeroActivo = (typeof usuarioActual !== 'undefined' && usuarioActual)
            ? usuarioActual
            : (document.getElementById('login_user')?.value || 'Admin');

        d.can = parseFloat((canDisponible - c).toFixed(3));
        d.subtotal = parseFloat((Math.max(0, (d.subtotal || 0) - m)).toFixed(2));
        vActual.total = parseFloat((Math.max(0, (vActual.total || 0) - m)).toFixed(2));
        vActual.updatedAt = ahoraMs;

        const quedaMercancia = detallesArray.some(item => parseFloat(item.can || 0) > 0);
        if (!quedaMercancia || vActual.total <= 0) {
            vActual.anulada = true;
            vActual.total = 0;
        }
        vActual.detalles = detallesArray;
        if (Array.isArray(vActual.items)) vActual.items = detallesArray;

        const docVentaReal = String(vActual.doc_id || vActual.id || idVentaForzado || '').trim();
        const folioCorto = String(vActual.folio || docVentaReal.split('_').pop() || docVentaReal).trim();

        const sucursalVenta = String(vActual.sucursal || (typeof sucursalActual !== 'undefined' ? sucursalActual : 'Matriz')).replace(/📍/g, '').trim();
        const pOriginal = (typeof inv !== 'undefined' && inv[d.cod]) ? inv[d.cod] : {};
        const codMaestro = String(d.cod_maestro || (pOriginal.grupo && inv[pOriginal.grupo] ? pOriginal.grupo : d.cod)).trim();
        const pMaestro = (typeof inv !== 'undefined' && inv[codMaestro]) ? inv[codMaestro] : pOriginal;

        const stockAntesReal = (typeof obtenerStockRealSucursal === 'function')
            ? obtenerStockRealSucursal(pMaestro, sucursalVenta)
            : (parseFloat(pMaestro.stock?.[sucursalVenta] ?? 0) || 0);
        const stockDespuesReal = parseFloat((stockAntesReal + c).toFixed(3));

        if (typeof inv !== 'undefined' && inv[codMaestro]) {
            if (!inv[codMaestro].stock || typeof inv[codMaestro].stock !== 'object') inv[codMaestro].stock = {};
            inv[codMaestro].stock[sucursalVenta] = stockDespuesReal;
            inv[codMaestro].updatedAt = ahoraMs;
            inv[codMaestro].sync_pendiente = true;

            if (window.dbLocal && dbLocal.productos) await dbLocal.productos.put(inv[codMaestro]).catch(() => {});
            try { localStorage.setItem("pos_precision_v6", JSON.stringify(inv)); } catch (_) {}

            if (typeof pb !== 'undefined' && negocioId && navigator.onLine) {
                try {
                    const { pb_id, sync_pendiente, stock_pendiente, ...restoProd } = inv[codMaestro];
                    const dataProdLimpia = typeof limpiarProductoParaNube === 'function' ? limpiarProductoParaNube(restoProd) : restoProd;
                    const payloadProd = { negocio_id: negocioId, doc_id: codMaestro, data: dataProdLimpia };

                    if (pb_id && pb_id.length === 15) {
                        await pb.collection('inventario').update(pb_id, payloadProd, { requestKey: null });
                    } else {
                        const codEsc = codMaestro.replace(/"/g, '\\"');
                        const ex = await pb.collection('inventario').getList(1, 1, {
                            filter: `negocio_id = "${negocioId}" && doc_id = "${codEsc}"`,
                            requestKey: null
                        });
                        if (ex.items?.length > 0) {
                            await pb.collection('inventario').update(ex.items[0].id, payloadProd, { requestKey: null });
                            inv[codMaestro].pb_id = ex.items[0].id;
                        } else {
                            const creado = await pb.collection('inventario').create(payloadProd, { requestKey: null });
                            inv[codMaestro].pb_id = creado.id;
                        }
                    }
                    inv[codMaestro].sync_pendiente = false;
                    if (window.dbLocal && dbLocal.productos) await dbLocal.productos.put(inv[codMaestro]).catch(() => {});
                } catch (e) {
                    console.warn("⚠️ Stock devuelto guardado offline, pendiente de subir:", e);
                }
            }
        }

        const idKardexDev = `${ahoraMs}_${Math.floor(Math.random() * 1000)}`;
        let movKardex = {
            id: idKardexDev,
            doc_id: idKardexDev,
            timestamp_ms: ahoraMs,
            fecha: typeof getFechaLocal === 'function' ? getFechaLocal() : new Date().toISOString().split('T')[0],
            hora: new Date().toLocaleTimeString(),
            codigo: codMaestro,
            nombre: d.nom || 'Producto',
            tipo: 'ANULACIÓN',
            cantidad: c,
            stock_antes: stockAntesReal,
            stock_despues: stockDespuesReal,
            precio: precioUnitario,
            costo: parseFloat(pMaestro.cos || pMaestro.costo || 0),
            sucursal: sucursalVenta,
            cajero: cajeroActivo,
            id_venta: docVentaReal || folioCorto,
            calculado_local: esOffline,
            origen_calculado_local: esOffline,
            sync_pendiente: true
        };

        if (typeof window.preprocesarMovimientoKardex === 'function') {
            movKardex = window.preprocesarMovimientoKardex(movKardex) || movKardex;
        }
        if (Array.isArray(window.historialKardex)) window.historialKardex.unshift(movKardex);
        if (window.dbLocal && dbLocal.kardex) await dbLocal.kardex.put(movKardex).catch(() => {});
        window.kardexIndexado = null;

        if (typeof pb !== 'undefined' && negocioId && navigator.onLine) {
            try {
                const { sync_pendiente, _ts, _txt, _suc, ...movLimpio } = movKardex;
                await pb.collection('kardex').create({
                    negocio_id: negocioId,
                    doc_id: idKardexDev,
                    stock_antes: stockAntesReal,
                    stock_despues: stockDespuesReal,
                    data: movLimpio
                }, { requestKey: null });
                movKardex.sync_pendiente = false;
                if (window.dbLocal && dbLocal.kardex) await dbLocal.kardex.put(movKardex).catch(() => {});
            } catch (e) {
                console.warn("⚠️ Kardex guardado offline, pendiente de subir:", e);
            }
        }

        if (typeof window.filtrarKardex === 'function') window.filtrarKardex();

        const idCliente = String(vActual.cliente_tel || vActual.cliente || vActual.cli || vActual.nom_cliente || vActual.nom || "").trim();
        let esCredito = false;
        if (Array.isArray(vActual.pagos) && vActual.pagos.length > 0) {
            esCredito = vActual.pagos.some(p => String(p.metodo || "").toLowerCase().includes("crédito") || String(p.metodo || "").toLowerCase().includes("credito"));
        } else {
            esCredito = String(vActual.metodo || "").toLowerCase().includes("crédito") || String(vActual.metodo || "").toLowerCase().includes("credito");
        }

        if (esCredito && idCliente && typeof clientes !== "undefined") {
            const claveCliente = clientes[idCliente]
                ? idCliente
                : Object.keys(clientes).find(k => k === idCliente || String(clientes[k].nom).trim() === idCliente || String(clientes[k].tel).trim() === idCliente);

            if (claveCliente && clientes[claveCliente]) {
                const cli = clientes[claveCliente];
                const nuevoHistorial = {
                    id_venta: docVentaReal || folioCorto,
                    fecha: typeof getFechaLocal === "function" ? getFechaLocal() : new Date().toISOString().split("T")[0],
                    hora: new Date().toLocaleTimeString(),
                    tipo: "Abono (Devolución Parcial)",
                    monto: m,
                    detalle: `Devolución: ${c}x ${d.nom} (Ticket #${folioCorto})`
                };

                if (typeof pb !== "undefined" && negocioId && navigator.onLine) {
                    try {
                        const clNube = await pb.collection("clientes").getFirstListItem(
                            `negocio_id = "${negocioId}" && doc_id = "${claveCliente}"`,
                            { requestKey: null }
                        );
                        const saldoRealNube = parseFloat(clNube.data.saldo) || 0;
                        clNube.data.saldo = parseFloat(Math.max(0, saldoRealNube - m).toFixed(2));
                        if (!Array.isArray(clNube.data.historial)) clNube.data.historial = [];
                        clNube.data.historial.push(nuevoHistorial);
                        await pb.collection("clientes").update(clNube.id, { data: clNube.data }, { requestKey: null });
                        cli.saldo = clNube.data.saldo;
                        cli.historial = clNube.data.historial;
                        try { localStorage.setItem("pos_clientes_v7", JSON.stringify(clientes)); } catch (_) {}
                    } catch (e) { console.warn("Error restando deuda parcial en PB", e); }
                } else {
                    cli.saldo = parseFloat(Math.max(0, (parseFloat(cli.saldo) || 0) - m).toFixed(2));
                    if (!Array.isArray(cli.historial)) cli.historial = [];
                    cli.historial.push(nuevoHistorial);
                    try { localStorage.setItem("pos_clientes_v7", JSON.stringify(clientes)); } catch (_) {}
                }
            }
        } else {
            const nm = {
                id: ahoraMs,
                fecha: typeof getFechaLocal === 'function' ? getFechaLocal() : new Date().toISOString().split('T')[0],
                hora: new Date().toLocaleTimeString(),
                cajero: cajeroActivo,
                sucursal: sucursalVenta,
                tipo: 'Retiro',
                monto: m,
                motivo: `DEVOL. EFECTIVO: ${d.nom}`,
                id_venta_origen: docVentaReal || folioCorto
            };
            if (typeof window.actualizarAcumuladorSesion === 'function') window.actualizarAcumuladorSesion('retiro', m);
            if (typeof movimientos !== 'undefined') {
                movimientos.push(nm);
                try { localStorage.setItem("pos_movimientos_v1", JSON.stringify(movimientos)); } catch (_) {}
            }
        }

        vActual.sync_pendiente = true;
        if (typeof visorIndices !== 'undefined' && typeof currentVisorPos !== 'undefined') visorIndices[currentVisorPos] = vActual;
        if (typeof ventas !== 'undefined' && Array.isArray(ventas)) {
            const idx = ventas.findIndex(x =>
                String(x.id) === docVentaReal ||
                String(x.doc_id) === docVentaReal ||
                (folioCorto && String(x.id).endsWith(folioCorto))
            );
            if (idx !== -1) ventas[idx] = vActual;
            try { localStorage.setItem("pos_ventas_v6", JSON.stringify(ventas)); } catch (_) {}
        }
        if (window.dbLocal && dbLocal.ventas) await dbLocal.ventas.put(vActual);

        if (typeof pb !== 'undefined' && negocioId && navigator.onLine) {
            try {
                const docEsc = docVentaReal.replace(/"/g, '\\"');
                let registrosPB = await pb.collection("ventas").getFullList({
                    filter: `negocio_id = "${negocioId}" && doc_id = "${docEsc}"`,
                    requestKey: null
                });

                if (registrosPB.length === 0 && folioCorto) {
                    const folioEsc = folioCorto.replace(/"/g, '\\"');
                    registrosPB = await pb.collection("ventas").getFullList({
                        filter: `negocio_id = "${negocioId}" && doc_id ~ "${folioEsc}"`,
                        requestKey: null
                    });
                }

                if (registrosPB.length === 0 && vActual.pb_record_id && vActual.pb_record_id.length === 15) {
                    registrosPB = [{ id: vActual.pb_record_id, doc_id: docVentaReal }];
                }

                if (registrosPB.length > 0) {
                    const { sync_pendiente, pb_record_id, ...ventaLimpiaNube } = vActual;
                    await Promise.all(registrosPB.map(reg =>
                        pb.collection("ventas").update(reg.id, {
                            negocio_id: negocioId,
                            doc_id: reg.doc_id || docVentaReal,
                            data: ventaLimpiaNube
                        }, { requestKey: null })
                    ));
                    vActual.pb_record_id = registrosPB[0].id;
                    vActual.sync_pendiente = false;
                    if (typeof visorIndices !== 'undefined' && typeof currentVisorPos !== 'undefined') visorIndices[currentVisorPos] = vActual;
                    if (window.dbLocal && dbLocal.ventas) await dbLocal.ventas.put(vActual);
                }
            } catch (e) {
                console.warn("⚠️ PB rechazó la devolución instantánea:", e);
            }
        }

        if (typeof renderI === 'function') renderI();
        if (typeof renderVisorActivo === 'function') renderVisorActivo();
        else if (typeof filtrarVisorTickets === 'function') await filtrarVisorTickets();
    } catch (error) {
        console.error("Error en devolución:", error);
    } finally {
        if (modal) modal.style.opacity = '1';
        window._devolviendoArticuloActivo = false;
    }
};

window._ticketsAnulandoSet = window._ticketsAnulandoSet || new Set();

window.anularVentaVisor = async function() {
    if (window._anulandoVentaActiva) return;

    const vVisor = (typeof visorIndices !== 'undefined' && typeof currentVisorPos !== 'undefined') ? visorIndices[currentVisorPos] : null;
    if (!vVisor) { alert("❌ No se encontró la venta en pantalla."); return; }

    const docIdTicket = String(vVisor.doc_id || vVisor.id || '').trim();
    const folioCortoTicket = String(vVisor.folio || docIdTicket.split('_').pop() || docIdTicket).trim();
    const vReal = (typeof ventas !== 'undefined' && Array.isArray(ventas))
        ? (ventas.find(v => (docIdTicket && (String(v.doc_id || '') === docIdTicket || String(v.id || '') === docIdTicket)) || (folioCortoTicket && String(v.folio || '') === folioCortoTicket)) || vVisor)
        : vVisor;

    if (vReal.anulada || vVisor.anulada || (docIdTicket && window._ticketsAnulandoSet.has(docIdTicket))) {
        alert("⚠️ Esta venta ya está anulada o se está anulando en este momento.");
        return;
    }
    if (!confirm("¿Anular esta venta?\n\nSe devolverá el stock, se ajustará el dinero en caja y se descontará la deuda del cliente (si aplica).")) return;

    window._anulandoVentaActiva = true;
    if (docIdTicket) window._ticketsAnulandoSet.add(docIdTicket);

    const modal = document.getElementById('modalVisor');
    const btnAnular = document.getElementById('btn_anular_visor') || document.getElementById('btn_anular_ticket');
    if (modal) modal.style.opacity = '0.5';
    if (btnAnular) { btnAnular.disabled = true; btnAnular.innerText = "⏳ ANULANDO..."; }

    try {
        const ahoraMs = Date.now();
        const negocioId = (typeof pb !== 'undefined' && pb.authStore?.model?.negocio_id) ? pb.authStore.model.negocio_id : (localStorage.getItem('pos_negocio_id_saas') || '');
        const cajeroActivo = (typeof usuarioActual !== 'undefined' && usuarioActual) ? usuarioActual : 'Admin';
        const hoy = typeof getFechaLocal === 'function' ? getFechaLocal() : new Date().toISOString().split('T')[0];
        const horaActual = new Date().toLocaleTimeString();
        const esOffline = !navigator.onLine;

        let registroVentaPB = null;
        if (typeof pb !== 'undefined' && negocioId && navigator.onLine) {
            try {
                const idEsc = (docIdTicket || folioCortoTicket).replace(/"/g, '\\"');
                let resPB = await pb.collection("ventas").getFullList({ filter: `negocio_id = "${negocioId}" && doc_id = "${idEsc}"`, requestKey: null });
                if (resPB.length === 0 && folioCortoTicket) {
                    const folEsc = folioCortoTicket.replace(/"/g, '\\"');
                    resPB = await pb.collection("ventas").getFullList({ filter: `negocio_id = "${negocioId}" && doc_id ~ "${folEsc}"`, requestKey: null });
                }
                if (resPB.length > 0) {
                    registroVentaPB = resPB[0];
                    if (registroVentaPB.data?.anulada === true) {
                        vReal.anulada = true; vVisor.anulada = true; vReal.sync_pendiente = false;
                        if (window.dbLocal?.ventas) await dbLocal.ventas.put(vReal).catch(() => {});
                        try { localStorage.setItem("pos_ventas_v6", JSON.stringify(ventas)); } catch (_) {}
                        alert("⚠️ Esta venta ya había sido anulada desde otra caja o pestaña.");
                        if (typeof filtrarVisorTickets === 'function') await filtrarVisorTickets();
                        else if (typeof renderVisorActivo === 'function') renderVisorActivo();
                        return;
                    }
                }
            } catch (_) {}
        }

        vReal.anulada = true; vReal.updatedAt = ahoraMs; vReal.sync_pendiente = true; vVisor.anulada = true;
        if (typeof ventas !== 'undefined' && Array.isArray(ventas)) {
            const idxV = ventas.findIndex(v => (docIdTicket && (String(v.doc_id || '') === docIdTicket || String(v.id || '') === docIdTicket)) || (folioCortoTicket && String(v.folio || '') === folioCortoTicket));
            if (idxV !== -1) ventas[idxV] = vReal;
            try { localStorage.setItem("pos_ventas_v6", JSON.stringify(ventas)); } catch (_) {}
        }
        if (window.dbLocal?.ventas) await dbLocal.ventas.put(vReal).catch(() => {});

        const detallesVenta = Array.isArray(vReal.detalles) ? vReal.detalles : (Array.isArray(vReal.items) ? vReal.items : []);
        const sucursalVenta = String(vReal.sucursal || (typeof sucursalActual !== "undefined" ? sucursalActual : "Matriz")).replace(/📍/g, '').trim();

        for (let d of detallesVenta) {
            const cantidad = parseFloat(d.can) || 0;
            if (cantidad <= 0) continue;
            const codigoVenta = String(d.cod || d.codigo || "").trim();
            const productoOriginal = (typeof inv !== 'undefined' && inv[codigoVenta]) ? inv[codigoVenta] : null;
            let codMaestro = String(d.cod_maestro || (productoOriginal ? (productoOriginal.cod_maestro || productoOriginal.grupo || codigoVenta) : codigoVenta)).trim();
            if (typeof inv !== 'undefined') {
                if (!inv[codMaestro] && inv[codigoVenta]) codMaestro = codigoVenta;
                if (!inv[codMaestro]) continue;
            }
            const producto = inv[codMaestro];
            const stockAntes = (typeof obtenerStockRealSucursal === 'function')
                ? obtenerStockRealSucursal(producto, sucursalVenta)
                : (parseFloat(producto.stock?.[sucursalVenta] ?? producto.stock ?? producto.existencia ?? 0) || 0);
            const stockDespues = parseFloat((stockAntes + cantidad).toFixed(3));

            if (typeof inv !== 'undefined' && producto) {
                if (!producto.stock || typeof producto.stock !== "object") producto.stock = {};
                producto.stock[sucursalVenta] = stockDespues;
                producto.updatedAt = ahoraMs;
                producto.sync_pendiente = true;
                if (window.dbLocal?.productos) await dbLocal.productos.put(producto).catch(() => {});
                try { localStorage.setItem("pos_precision_v6", JSON.stringify(inv)); } catch (_) {}
            }

            const idKardexAnula = `${ahoraMs}_${Math.floor(Math.random() * 1000)}`;
            const precioUnit = d.subtotal && cantidad > 0 ? (d.subtotal / cantidad) : (parseFloat(d.pv) || 0);
            let movKardex = {
                id: idKardexAnula, doc_id: idKardexAnula, timestamp_ms: ahoraMs,
                fecha: hoy, hora: horaActual, codigo: codMaestro, nombre: d.nom || producto?.nom || 'Producto',
                tipo: 'ANULACIÓN', cantidad: cantidad, stock_antes: stockAntes, stock_despues: stockDespues,
                precio: precioUnit, costo: parseFloat(producto?.cos || producto?.costo || 0),
                sucursal: sucursalVenta, cajero: cajeroActivo, id_venta: docIdTicket || folioCortoTicket,
                calculado_local: esOffline, origen_calculado_local: esOffline, sync_pendiente: true
            };
            if (typeof window.preprocesarMovimientoKardex === 'function') movKardex = window.preprocesarMovimientoKardex(movKardex) || movKardex;
            if (Array.isArray(window.historialKardex)) window.historialKardex.unshift(movKardex);
            if (window.dbLocal?.kardex) await dbLocal.kardex.put(movKardex).catch(() => {});
            window.kardexIndexado = null;

            if (typeof pb !== 'undefined' && negocioId && navigator.onLine) {
                try {
                    const { sync_pendiente, _ts, _txt, _suc, ...limpioK } = movKardex;
                    await pb.collection('kardex').create({ negocio_id: negocioId, doc_id: idKardexAnula, stock_antes: stockAntes, stock_despues: stockDespues, data: limpioK }, { requestKey: null });
                    movKardex.sync_pendiente = false;
                    if (window.dbLocal?.kardex) await dbLocal.kardex.put(movKardex).catch(() => {});
                } catch (_) {}
                try {
                    const codEsc = codMaestro.replace(/"/g, '\\"');
                    const pNube = await pb.collection("inventario").getFirstListItem(`negocio_id = "${negocioId}" && doc_id = "${codEsc}"`, { requestKey: null }).catch(() => null);
                    if (pNube && pNube.data) {
                        if (!pNube.data.stock || typeof pNube.data.stock !== 'object') pNube.data.stock = {};
                        pNube.data.stock[sucursalVenta] = parseFloat(((parseFloat(pNube.data.stock[sucursalVenta]) || 0) + cantidad).toFixed(3));
                        pNube.data.updatedAt = Date.now();
                        const dataLimpia = typeof limpiarProductoParaNube === 'function' ? limpiarProductoParaNube(pNube.data) : pNube.data;
                        await pb.collection("inventario").update(pNube.id, { data: dataLimpia, negocio_id: negocioId }, { requestKey: null });
                        producto.stock[sucursalVenta] = pNube.data.stock[sucursalVenta];
                        producto.pb_id = pNube.id; producto.sync_pendiente = false;
                        if (window.dbLocal?.productos) await dbLocal.productos.put(producto).catch(() => {});
                        try { localStorage.setItem("pos_precision_v6", JSON.stringify(inv)); } catch (_) {}
                    }
                } catch (_) {}
            }
        }

        let montoCreditoExacto = 0;
        const idCliente = String(vReal.cliente_tel || vReal.cliente || vReal.cli || vReal.nom_cliente || vReal.nom || "").trim();
        if (Array.isArray(vReal.pagos) && vReal.pagos.length > 0) {
            vReal.pagos.forEach(p => { const m = String(p.metodo || "").toLowerCase(); if (m.includes("crédito") || m.includes("credito")) montoCreditoExacto += (parseFloat(p.montoAplicado) || 0); });
        } else {
            const met = String(vReal.metodo || "").toLowerCase();
            if (met.includes("crédito") || met.includes("credito")) montoCreditoExacto = parseFloat(vReal.total) || 0;
        }

        if (montoCreditoExacto > 0 && idCliente && typeof clientes !== "undefined") {
            const claveCliente = clientes[idCliente] ? idCliente : Object.keys(clientes).find(k => k === idCliente || String(clientes[k].nom).trim() === idCliente || String(clientes[k].tel).trim() === idCliente);
            if (claveCliente && clientes[claveCliente]) {
                const c = clientes[claveCliente];
                const nuevoHistorial = { id_venta: docIdTicket || folioCortoTicket, fecha: hoy, hora: horaActual, tipo: "Abono (Anulación de Compra)", monto: montoCreditoExacto, detalle: `Cancelación Ticket #${folioCortoTicket}` };
                if (typeof pb !== "undefined" && negocioId && navigator.onLine) {
                    try {
                        const clNube = await pb.collection("clientes").getFirstListItem(`negocio_id = "${negocioId}" && doc_id = "${claveCliente}"`, { requestKey: null });
                        clNube.data.saldo = parseFloat(Math.max(0, (parseFloat(clNube.data.saldo) || 0) - montoCreditoExacto).toFixed(2));
                        if (!Array.isArray(clNube.data.historial)) clNube.data.historial = [];
                        clNube.data.historial.push(nuevoHistorial);
                        await pb.collection("clientes").update(clNube.id, { data: clNube.data }, { requestKey: null });
                        c.saldo = clNube.data.saldo; c.historial = clNube.data.historial;
                        try { localStorage.setItem("pos_clientes_v1", JSON.stringify(clientes)); } catch (_) {}
                    } catch (_) {}
                } else {
                    c.saldo = parseFloat(Math.max(0, (parseFloat(c.saldo) || 0) - montoCreditoExacto).toFixed(2));
                    if (!Array.isArray(c.historial)) c.historial = [];
                    c.historial.push(nuevoHistorial);
                    try { localStorage.setItem("pos_clientes_v1", JSON.stringify(clientes)); } catch (_) {}
                }
            }
        }

        let efectivoADescontar = 0, creditoADescontar = 0, incluyoTarjeta = false;
        if (typeof window.actualizarAcumuladorSesion === 'function') {
            if (Array.isArray(vReal.pagos) && vReal.pagos.length > 0) {
                vReal.pagos.forEach(p => {
                    const m = String(p.metodo || "").toLowerCase(), amt = parseFloat(p.montoAplicado) || 0;
                    if (m.includes('crédito') || m.includes('credito')) creditoADescontar += amt;
                    else if (m.includes('tarjeta')) { incluyoTarjeta = true; efectivoADescontar += (amt * 0.95); }
                    else efectivoADescontar += amt;
                });
            } else {
                const m = String(vReal.metodo || "").toLowerCase(), tot = parseFloat(vReal.total) || 0;
                if (m.includes('crédito') || m.includes('credito')) creditoADescontar += tot;
                else if (m.includes('tarjeta')) { incluyoTarjeta = true; efectivoADescontar += (tot * 0.95); }
                else efectivoADescontar += tot;
            }
            if (efectivoADescontar > 0) window.actualizarAcumuladorSesion('anulacion_venta_efectivo', efectivoADescontar);
            if (creditoADescontar > 0) window.actualizarAcumuladorSesion('anulacion_credito', creditoADescontar);
        }

        if (typeof pb !== "undefined" && negocioId && navigator.onLine) {
            try {
                let pbId = registroVentaPB?.id || (vReal.pb_record_id && vReal.pb_record_id.length === 15 ? vReal.pb_record_id : null);
                if (!pbId) {
                    const idEsc = (docIdTicket || folioCortoTicket).replace(/"/g, '\\"');
                    const res = await pb.collection("ventas").getFirstListItem(`negocio_id = "${negocioId}" && doc_id = "${idEsc}"`, { requestKey: null });
                    if (res) pbId = res.id;
                }
                const { sync_pendiente, pb_record_id, ...ventaLimpia } = vReal;
                await pb.collection("ventas").update(pbId, { negocio_id: negocioId, doc_id: registroVentaPB?.doc_id || docIdTicket || folioCortoTicket, data: ventaLimpia }, { requestKey: null });
                vReal.pb_record_id = pbId; vReal.sync_pendiente = false;
                if (window.dbLocal?.ventas) await dbLocal.ventas.put(vReal).catch(() => {});
            } catch (_) {}
        }

        if (typeof actualizarAcumuladorDiario === "function") { try { actualizarAcumuladorDiario(vReal, true); } catch (_) {} }

        let mensajeFinal = "✅ Venta anulada correctamente.\n\n📦 El stock fue devuelto y los saldos fueron ajustados.";
        if (efectivoADescontar > 0) {
            mensajeFinal += `\n\n💵 ENTREGAR EN EFECTIVO AL CLIENTE: $${efectivoADescontar.toFixed(2)}`;
            if (incluyoTarjeta) mensajeFinal += `\n(Se aplicó retención del 5% por comisión bancaria de tarjeta).`;
        }
        alert(mensajeFinal);

        if (typeof filtrarVisorTickets === 'function') await filtrarVisorTickets();
        else if (typeof renderVisorActivo === 'function') renderVisorActivo();
        if (typeof renderCorte === "function") renderCorte();
        if (typeof renderTablaInventario === "function") renderTablaInventario();
        if (typeof renderI === "function") renderI();
        if (typeof renderClientes === "function") renderClientes();
    } catch (err) {
        console.error("Error al anular la venta:", err);
    } finally {
        if (modal) modal.style.opacity = '1';
        if (btnAnular) { btnAnular.disabled = Boolean(vReal?.anulada); btnAnular.innerText = vReal?.anulada ? "❌ ANULADA" : "🔴 ANULAR"; }
        window._anulandoVentaActiva = false;
    }
};

if (!window._listenerOnlineComprasInstalado) {
    window._listenerOnlineComprasInstalado = true;
    window.addEventListener('online', () => {
        setTimeout(() => {
            if (typeof window.sincronizarComprasPendientes === 'function') window.sincronizarComprasPendientes();
            if (typeof window.sincronizarProductosPendientes === 'function') window.sincronizarProductosPendientes();
        }, 1800);
    });
}

function puedeAjustarSinPin() {
    const u = (typeof usuariosData !== 'undefined' && typeof usuarioActual !== 'undefined')
        ? usuariosData[usuarioActual]
        : null;
    if (!u) return false;
    const lista = u.permisos || u.perms || u.accesos || [];
    return Array.isArray(lista) && lista.includes('ajuste_sin_pin');
}

// =========================================================
// ⚙️ CONFIGURACIÓN Y MOTOR DE IMPRESIÓN MULTITAMAÑO (58/80)
// =========================================================
const CLAVE_CFG_IMPRESORA = 'pos_cfg_impresora_v1';
window.puertoImpresoraPos = null;

window.obtenerConfigImpresora = function() {
    const porDefecto = {
        modo: 'navegador', // 'navegador' | 'serial'
        ancho: 58,         // 58 | 80
        fontSize: 12,      // px para CSS
        feedLines: 3,      // renglones al final en ESC/POS
        baudRate: 9600,    // 9600 | 19200 | 38400 | 115200
        autoCut: false     // guillotina automática
    };
    try {
        const guardado = JSON.parse(localStorage.getItem(CLAVE_CFG_IMPRESORA) || '{}');
        return { ...porDefecto, ...guardado };
    } catch (_) {
        return porDefecto;
    }
};

// Aplica variables CSS y regla @page dinámica según 58mm u 80mm
window.aplicarEstilosImpresoraCSS = function() {
    const cfg = window.obtenerConfigImpresora();
    const es80 = Number(cfg.ancho) === 80;

    const anchoPapel = es80 ? '80mm' : '58mm';
    // Área real que quema el cabezal (puedes subir a '54mm'/'76mm' si en tu navegador se ve muy angosto)
    const anchoUtil  = cfg.anchoUtilMm ? `${cfg.anchoUtilMm}mm` : (es80 ? '72mm' : '48mm');

    document.documentElement.style.setProperty('--ticket-width', anchoUtil);
    document.documentElement.style.setProperty('--ticket-font', `${Number(cfg.fontSize) || 12}px`);

    let styleTag = document.getElementById('dynamic-print-size');
    if (!styleTag) {
        styleTag = document.createElement('style');
        styleTag.id = 'dynamic-print-size';
        document.head.appendChild(styleTag);
    }
    styleTag.textContent = `
        @media print {
            @page { size: ${anchoPapel} auto; margin: 0; }
        }
    `;
};

window.cargarUIConfigImpresora = function() {
    const cfg = window.obtenerConfigImpresora();
    const setVal = (id, val) => { const el = document.getElementById(id); if (el) el.value = val; };
    setVal('cfg_imp_modo', cfg.modo);
    setVal('cfg_imp_ancho', String(cfg.ancho));
    setVal('cfg_imp_font', cfg.fontSize);
    setVal('cfg_imp_feed', cfg.feedLines);
    setVal('cfg_imp_baud', String(cfg.baudRate));

    const chk = document.getElementById('cfg_imp_corte');
    if (chk) chk.checked = Boolean(cfg.autoCut);

    window.aplicarEstilosImpresoraCSS();
};

window.guardarConfigImpresora = function() {
    let prev = {};
    try { prev = JSON.parse(localStorage.getItem(CLAVE_CFG_IMPRESORA) || '{}'); } catch (_) {}

    const cfg = {
        ...prev, // Conserva usbVendorId / usbProductId si ya había una impresora USB vinculada
        modo: document.getElementById('cfg_imp_modo')?.value || 'navegador',
        ancho: Number(document.getElementById('cfg_imp_ancho')?.value || 58),
        fontSize: Number(document.getElementById('cfg_imp_font')?.value || 12),
        feedLines: Math.max(0, Math.min(10, Number(document.getElementById('cfg_imp_feed')?.value ?? 4))),
        baudRate: Number(document.getElementById('cfg_imp_baud')?.value || 9600),
        autoCut: Boolean(document.getElementById('cfg_imp_corte')?.checked)
    };
    localStorage.setItem(CLAVE_CFG_IMPRESORA, JSON.stringify(cfg));
    if (typeof window.aplicarEstilosImpresoraCSS === 'function') {
        window.aplicarEstilosImpresoraCSS();
    }
    window.actualizarEstadoImpresoraUI();
};

// Muestra en la etiqueta gris el estado real según el modo elegido
window.actualizarEstadoImpresoraUI = async function(msgManual = '') {
    const lbl = document.getElementById('estado_imp_serial');
    if (!lbl) return;
    const cfg = window.obtenerConfigImpresora();

    // Atenuar selector de baudios cuando no se usa Serial/COM
    const wrapBaud = document.getElementById('cfg_imp_baud')?.parentElement;
    if (wrapBaud) wrapBaud.style.opacity = cfg.modo === 'serial' ? '1' : '0.45';

    if (msgManual) {
        lbl.textContent = msgManual;
        return;
    }

    if (cfg.modo === 'navegador') {
        lbl.textContent = '🌐 Modo navegador activo (window.print)';
    } else if (cfg.modo === 'webusb') {
        if (!('usb' in navigator)) {
            lbl.textContent = '⚠️ Este navegador no soporta WebUSB';
            return;
        }
        const devs = await navigator.usb.getDevices();
        const dev = devs.find(d => d.vendorId === (cfg.usbVendorId || 0x0416)) || devs[0];
        lbl.textContent = dev
            ? `✅ WebUSB lista: ${(dev.productName || 'POS USB').trim()}`
            : '🔌 Pulsa "Vincular Puerto USB/COM" para autorizar USB';
    } else if (cfg.modo === 'serial') {
        if (!('serial' in navigator)) {
            lbl.textContent = '⚠️ Este navegador no soporta WebSerial';
            return;
        }
        const puertos = await navigator.serial.getPorts();
        lbl.textContent = (window.puertoImpresoraPos || puertos.length > 0)
            ? `✅ Puerto COM autorizado (${cfg.baudRate || 9600} bps)`
            : '🔌 Pulsa "Vincular Puerto USB/COM" para elegir COM';
    }
};

// Botón azul: Conectar o elegir dispositivo según esté en WebUSB o en Serial/COM
window.vincularPuertoImpresora = async function(forzarSelector = true) {
    const lbl = document.getElementById('estado_imp_serial');
    const cfg = window.obtenerConfigImpresora();

    if (cfg.modo === 'navegador') {
        if (forzarSelector) {
            alert('Selecciona primero "Directo WebUSB" o "Directo Serial / COM" en Modo de Impresión.');
        }
        return null;
    }

    // --- MODO 1: WEBUSB (WinUSB / POS-58) ---
    if (cfg.modo === 'webusb') {
        if (!('usb' in navigator)) {
            if (forzarSelector) alert('Este navegador no soporta WebUSB. Usa Chrome o Edge en PC.');
            return null;
        }
        try {
            let dev = null;
            if (forzarSelector) {
                dev = await navigator.usb.requestDevice({ filters: [] });
            } else {
                const devs = await navigator.usb.getDevices();
                dev = devs.find(d => d.vendorId === cfg.usbVendorId && (!cfg.usbProductId || d.productId === cfg.usbProductId))
                   || devs.find(d => d.vendorId === 0x0416)
                   || devs[0];
                if (!dev) dev = await navigator.usb.requestDevice({ filters: [] });
            }

            // Guardar VID/PID en la misma configuración para recordarla siempre
            const nuevaCfg = {
                ...cfg,
                usbVendorId: dev.vendorId,
                usbProductId: dev.productId,
                usbNombre: (dev.productName || 'POS USB').trim()
            };
            localStorage.setItem(CLAVE_CFG_IMPRESORA, JSON.stringify(nuevaCfg));
            if (lbl) lbl.textContent = `✅ WebUSB vinculada: ${nuevaCfg.usbNombre}`;
            return dev;
        } catch (err) {
            if (err.name !== 'NotFoundError') console.warn('No se vinculó WebUSB:', err);
            if (lbl) lbl.textContent = '⚠️ Sin impresora USB vinculada';
            return null;
        }
    }

    // --- MODO 2: WEBSERIAL (Puerto COM) ---
    if (!('serial' in navigator)) {
        if (forzarSelector) alert('Este navegador no soporta WebSerial. Usa Chrome o Edge en PC.');
        return null;
    }
    try {
        if (window.puertoImpresoraPos && window.puertoImpresoraPos.readable && forzarSelector) {
            try { await window.puertoImpresoraPos.close(); } catch (_) {}
            window.puertoImpresoraPos = null;
        }

        if (forzarSelector) {
            window.puertoImpresoraPos = await navigator.serial.requestPort();
        } else {
            const puertos = await navigator.serial.getPorts();
            window.puertoImpresoraPos = puertos[0] || await navigator.serial.requestPort();
        }

        if (!window.puertoImpresoraPos.readable) {
            await window.puertoImpresoraPos.open({ baudRate: cfg.baudRate || 9600 });
        }
        if (lbl) lbl.textContent = `✅ Puerto conectado (${cfg.baudRate} bps)`;
        return window.puertoImpresoraPos;
    } catch (err) {
        console.warn('No se vinculó puerto serial:', err);
        if (lbl) lbl.textContent = '⚠️ Sin puerto vinculado';
        return null;
    }
};

function limpiarTextoTermico(str) {
    return String(str || '')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/ñ/g, 'n')
        .replace(/Ñ/g, 'N')
        .replace(/[¡¿]/g, '')
        .replace(/[^\x20-\x7E\n]/g, '');
}

// Formatea 3 columnas adaptándose a 32 cols (58mm) o 48 cols (80mm)
function formatearLineaItem(cant, desc, imp, totalCols) {
    const wCant = totalCols >= 48 ? 6 : 4;
    const wImp  = totalCols >= 48 ? 11 : 9;
    const wDesc = totalCols - wCant - wImp;

    const colCant = String(cant).padEnd(wCant, ' ').slice(0, wCant);
    const colImp  = String(imp).padStart(wImp, ' ').slice(-wImp);
    let texto = limpiarTextoTermico(desc).trim();

    const lineas = [];
    lineas.push(colCant + texto.slice(0, wDesc).padEnd(wDesc, ' ') + colImp);

    let resto = texto.slice(wDesc).trim();
    const sangria = ' '.repeat(wCant);
    while (resto.length > 0) {
        lineas.push(sangria + resto.slice(0, wDesc));
        resto = resto.slice(wDesc).trim();
    }
    return lineas.join('\n') + '\n';
}

// Construye el Uint8Array puro ESC/POS (sirve idéntico para WebUSB y para WebSerial)
function construirBytesTicketEscPos(datosVenta, cfg) {
    const cols = Number(cfg.ancho) === 80 ? 48 : 32;
    const enc = new TextEncoder();
    const bytes = [];
    const push = (...a) => bytes.push(...a);
    const txt = s => push(...enc.encode(limpiarTextoTermico(s)));

    const sep = '-'.repeat(cols) + '\n';
    const wCant = cols >= 48 ? 6 : 4;
    const wImp  = cols >= 48 ? 11 : 9;
    const wDesc = cols - wCant - wImp;
    const headerTabla = 'Cant'.padEnd(wCant, ' ') + 'Desc'.padEnd(wDesc, ' ') + 'Importe'.padStart(wImp, ' ') + '\n';

    // Inicializar + Encabezado centrado en doble tamaño y negrita
    push(0x1B, 0x40);                         // ESC @ (Init)
    push(0x1B, 0x61, 0x01, 0x1B, 0x45, 0x01, 0x1D, 0x21, 0x11);
    txt((datosVenta.sucursal || 'MI NEGOCIO') + '\n');
    push(0x1D, 0x21, 0x00, 0x1B, 0x45, 0x00); // Tamaño normal, sin negrita

    if (datosVenta.detalles) {
        txt(datosVenta.detalles + '\n');
    }
    txt('COMPROBANTE DE VENTA\n');
    txt(sep);

    // Datos de fecha y cliente a la izquierda (compactando fecha en 58mm para no partir la última letra)
    push(0x1B, 0x61, 0x00);
    const fechaCompacta = String(datosVenta.fecha || '').replace(', ', ' ');
    let lineaFecha = datosVenta.sucursal ? `${fechaCompacta} ${datosVenta.sucursal}` : fechaCompacta;
    if (lineaFecha.length > cols && datosVenta.sucursal) {
        txt(fechaCompacta + '\n');
    } else if (lineaFecha.trim()) {
        txt(lineaFecha + '\n');
    }
    txt(`Cliente: ${datosVenta.cliente || 'Publico General'}\n`);

    push(0x1B, 0x45, 0x01);
    txt(headerTabla);
    push(0x1B, 0x45, 0x00);
    txt(sep);

    // Productos
    (datosVenta.items || []).forEach(it => {
        txt(formatearLineaItem(it.cant, it.nombre, `$${Number(it.importe || 0).toFixed(2)}`, cols));
    });

    // Totales a la derecha
    txt(sep);
    push(0x1B, 0x61, 0x02, 0x1B, 0x45, 0x01);
    txt(`TOTAL: $${Number(datosVenta.total || 0).toFixed(2)}\n`);
    push(0x1B, 0x45, 0x00);
    txt(`Metodo: ${datosVenta.metodo || 'Efectivo'}\n`);
    txt(`Pago con: $${Number(datosVenta.pagoCon || 0).toFixed(2)}\n`);
    txt(`Cambio/Deuda: $${Number(datosVenta.cambio || 0).toFixed(2)}\n`);
    if (datosVenta.atendio) {
        txt(`Atendio: ${datosVenta.atendio}\n`);
    }

    // Pie de ticket + avance configurado + corte opcional
    push(0x1B, 0x61, 0x01);
    txt('\n' + (datosVenta.mensaje || 'Gracias por su Preferencia\nNo fiscal') + '\n');

    const saltos = Math.max(0, Number(cfg.feedLines ?? 4));
    if (saltos > 0) txt('\n'.repeat(saltos));

    if (cfg.autoCut) {
        push(0x1D, 0x56, 0x01); // GS V 1 (Corte parcial estándar)
    }

    return new Uint8Array(bytes);
}

// Envía los bytes ESC/POS por el canal configurado (WebUSB o WebSerial)
window.imprimirTicketEscPos = async function(datosVenta) {
    const cfg = window.obtenerConfigImpresora();
    const payload = construirBytesTicketEscPos(datosVenta, cfg);

    // --- CANAL WEBUSB ---
    if (cfg.modo === 'webusb') {
        const dev = await window.vincularPuertoImpresora(false);
        if (!dev) return false;

        let ifaceNum = 0, epOut = null;
        try {
            if (!dev.opened) await dev.open();
            if (dev.configuration === null) await dev.selectConfiguration(1);

            for (const iface of dev.configuration.interfaces) {
                const ep = iface.alternate.endpoints.find(e => e.direction === 'out');
                if (ep) {
                    ifaceNum = iface.interfaceNumber;
                    epOut = ep.endpointNumber;
                    break;
                }
            }
            if (epOut === null) throw new Error('No se encontró endpoint OUT en la impresora USB');

            await dev.claimInterface(ifaceNum);
            await dev.transferOut(epOut, payload);
            await dev.releaseInterface(ifaceNum);
            await dev.close();
            return true;
        } catch (err) {
            console.error('❌ Error al imprimir por WebUSB:', err);
            if (dev && dev.opened) { try { await dev.close(); } catch (_) {} }
            return false;
        }
    }

    // --- CANAL WEBSERIAL ---
    if (cfg.modo === 'serial') {
        const port = window.puertoImpresoraPos || await window.vincularPuertoImpresora(false);
        if (!port) return false;

        const writer = port.writable.getWriter();
        try {
            await writer.write(payload);
            return true;
        } catch (err) {
            console.error('❌ Error al imprimir por WebSerial:', err);
            return false;
        } finally {
            writer.releaseLock();
        }
    }

    return false;
};

// Función puente única: decide sola entre WebUSB, WebSerial o window.print()
window.imprimirTicketSistema = async function(datosVenta, fallbackPrintFn) {
    const cfg = window.obtenerConfigImpresora();

    if ((cfg.modo === 'webusb' && 'usb' in navigator) || (cfg.modo === 'serial' && 'serial' in navigator)) {
        const ok = await window.imprimirTicketEscPos(datosVenta);
        if (ok) return;
    }

    // Respaldo suave a window.print() si eligieron Navegador, están en celular o falló el cable
    if (typeof window.aplicarEstilosImpresoraCSS === 'function') {
        window.aplicarEstilosImpresoraCSS();
    }
    if (typeof fallbackPrintFn === 'function') {
        fallbackPrintFn();
    } else {
        window.print();
    }
};

window.probarImpresionConfig = function() {
    window.guardarConfigImpresora();
    const cfg = window.obtenerConfigImpresora();
    const demo = {
        sucursal: typeof sucursalActual !== 'undefined' ? sucursalActual : 'San Martin',
        fecha: new Date().toLocaleString(),
        cliente: 'Publico General',
        items: [
            { cant: 1, nombre: `Prueba Rollo ${cfg.ancho}mm`, importe: 25.00 },
            { cant: 2, nombre: 'Producto Largo Para Probar Salto Linea', importe: 50.00 }
        ],
        total: 75.00,
        metodo: 'Efectivo',
        pagoCon: 100.00,
        cambio: 25.00,
        atendio: (typeof usuarioActual !== 'undefined' && usuarioActual?.nombre) ? usuarioActual.nombre : 'Admin'
    };
    window.imprimirTicketSistema(demo);
};

// ====================================================================
// ⌨️ NAVEGACIÓN CON FLECHAS EN #modalTicket
// ====================================================================
(function configurarTecladoModalTicket() {
    function obtenerModalYBotones() {
        const modal = document.getElementById('modalTicket');
        if (!modal || getComputedStyle(modal).display === 'none') return null;

        const botones = Array.from(modal.querySelectorAll('button'))
            .filter(b => b.offsetParent !== null);

        if (botones.length < 2) return null;
        return { modal, botones };
    }

    function resaltarBotonActivo(botones, activo) {
        botones.forEach(btn => {
            if (btn === activo) {
                btn.style.outline = '3px solid #111';
                btn.style.outlineOffset = '2px';
                btn.style.transform = 'scale(1.02)';
            } else {
                btn.style.outline = 'none';
                btn.style.transform = 'scale(1)';
            }
        });
    }

    function cerrarModalTicket(modal, btnCerrar) {
        if (typeof window.cerrarModalTicket === 'function') {
            window.cerrarModalTicket();
        } else if (typeof window.cerrarTicket === 'function') {
            window.cerrarTicket();
        } else if (btnCerrar) {
            btnCerrar.click();
        } else if (modal) {
            modal.style.display = 'none';
        }
    }

    // 1. Al abrirse #modalTicket, enfoca por defecto el primer botón (CERRAR)
    const modalEl = document.getElementById('modalTicket');
    if (modalEl) {
        let estabaAbierto = getComputedStyle(modalEl).display !== 'none';
        new MutationObserver(() => {
            const abiertoAhora = getComputedStyle(modalEl).display !== 'none';
            if (abiertoAhora && !estabaAbierto) {
                setTimeout(() => {
                    const ctx = obtenerModalYBotones();
                    if (!ctx) return;
                    ctx.botones[0].focus();
                    resaltarBotonActivo(ctx.botones, ctx.botones[0]);
                }, 60);
            }
            estabaAbierto = abiertoAhora;
        }).observe(modalEl, { attributes: true, attributeFilter: ['style', 'class'] });
    }

    // 2. Control de Flechas, Enter y Escape
    document.addEventListener('keydown', (e) => {
        const ctx = obtenerModalYBotones();
        if (!ctx) return;

        const { modal, botones } = ctx;
        let idx = botones.indexOf(document.activeElement);
        if (idx === -1) idx = 0;

        if (e.key === 'ArrowRight' || e.key === 'ArrowDown') {
            e.preventDefault();
            e.stopPropagation();
            const sig = botones[(idx + 1) % botones.length];
            sig.focus();
            resaltarBotonActivo(botones, sig);
        } else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') {
            e.preventDefault();
            e.stopPropagation();
            const ant = botones[(idx - 1 + botones.length) % botones.length];
            ant.focus();
            resaltarBotonActivo(botones, ant);
        } else if (e.key === 'Enter') {
            e.preventDefault();
            e.stopPropagation();
            botones[idx].click();
        } else if (e.key === 'Escape') {
            e.preventDefault();
            e.stopPropagation();
            cerrarModalTicket(modal, botones[0]);
        }
    }, true);
})();
// Inicializar al arrancar la app
document.addEventListener('DOMContentLoaded', () => {
    window.cargarUIConfigImpresora();
});

// Inicia Bloque de Cortes de caja
window.CLAVE_MODO_CORTE = 'pos_modo_corte_preferido';
window.modoCorteActual = localStorage.getItem(window.CLAVE_MODO_CORTE) || 'rapido';
window.sesionCorteEnCurso = null;

const DENOMINACIONES_MXN = [1000, 500, 200, 100, 50, 20, 10, 5, 2, 1, 0.5];

window.calcularEsperadoSesion = function(s) {
    if (!s) return 0;
    const inicial = parseFloat(s.monto_inicial) || 0;
    const ventasEf = parseFloat(s.total_ventas_efectivo) || 0;
    const ingresos = parseFloat(s.total_ingresos) || 0;
    const comprasEf = parseFloat(s.total_compras_efectivo) || 0;
    const gastos = parseFloat(s.total_gastos) || 0;
    return parseFloat((inicial + ventasEf + ingresos - comprasEf - gastos).toFixed(2));
};

window.construirGridCalcRapido = function() {
    const grid = document.getElementById('rapido_grid_denominaciones');
    if (!grid) return;
    const denoms = window.DENOMINACIONES_MXN || [1000, 500, 200, 100, 50, 20, 10, 5, 2, 1, 0.5];
    grid.innerHTML = denoms.map((d, idx) => {
        const id = `rdenom_${String(d).replace('.', '_')}`;
        const label = d >= 20 ? `💵 $${d}` : `🪙 $${d}`;
        return `
            <div style="display:flex; align-items:center; justify-content:space-between; background:#fff; padding:5px 8px; border-radius:6px; border:1px solid #e5e5e5;">
                <span style="font-weight:bold; font-size:12px;">${label}</span>
                <input type="number" id="${id}" min="0" step="1" placeholder="0"
                    oninput="recalcularCalcRapido()"
                    onkeydown="saltarDenominacionRapido(event, ${idx})"
                    style="width:58px; padding:4px; text-align:center; border:1px solid #ccc; border-radius:4px;">
            </div>
        `;
    }).join('');
};

window.saltarDenominacionRapido = function(e, idx) {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    const denoms = window.DENOMINACIONES_MXN || [1000, 500, 200, 100, 50, 20, 10, 5, 2, 1, 0.5];
    const siguiente = denoms[idx + 1];
    if (siguiente !== undefined) {
        const elSig = document.getElementById(`rdenom_${String(siguiente).replace('.', '_')}`);
        if (elSig) { elSig.focus(); elSig.select(); }
    } else {
        window.aplicarCalcRapido();
    }
};

window.toggleCalcRapido = function() {
    const panel = document.getElementById('rapido_calc_panel');
    const btn = document.getElementById('btn_toggle_calc_rapido');
    if (!panel) return;
    const abrir = panel.style.display === 'none';
    if (abrir) {
        if (!document.getElementById('rapido_grid_denominaciones')?.children.length) {
            window.construirGridCalcRapido();
        }
        panel.style.display = 'block';
        if (btn) btn.innerText = '✖ Ocultar calculadora';
        const denoms = window.DENOMINACIONES_MXN || [1000, 500, 200, 100, 50, 20, 10, 5, 2, 1, 0.5];
        const primero = document.getElementById(`rdenom_${String(denoms[0]).replace('.', '_')}`);
        if (primero) setTimeout(() => primero.focus(), 50);
    } else {
        panel.style.display = 'none';
        if (btn) btn.innerText = '🧮 Contar billetes';
    }
};

window.recalcularCalcRapido = function() {
    const denoms = window.DENOMINACIONES_MXN || [1000, 500, 200, 100, 50, 20, 10, 5, 2, 1, 0.5];
    let total = 0;
    denoms.forEach(d => {
        const el = document.getElementById(`rdenom_${String(d).replace('.', '_')}`);
        const cant = parseInt(el?.value, 10) || 0;
        if (cant > 0) total += cant * d;
    });
    const elTotal = document.getElementById('rapido_calc_total');
    if (elTotal) elTotal.innerText = total.toFixed(2);
    return parseFloat(total.toFixed(2));
};

window.limpiarCalcRapido = function() {
    const denoms = window.DENOMINACIONES_MXN || [1000, 500, 200, 100, 50, 20, 10, 5, 2, 1, 0.5];
    denoms.forEach(d => {
        const el = document.getElementById(`rdenom_${String(d).replace('.', '_')}`);
        if (el) el.value = '';
    });
    window.recalcularCalcRapido();
};

window.aplicarCalcRapido = function() {
    const total = window.recalcularCalcRapido();
    const input = document.getElementById('rapido_contado');
    if (input) input.value = total.toFixed(2);
    if (typeof window.recalcularResultadoRapido === 'function') window.recalcularResultadoRapido();
    const panel = document.getElementById('rapido_calc_panel');
    const btn = document.getElementById('btn_toggle_calc_rapido');
    if (panel) panel.style.display = 'none';
    if (btn) btn.innerText = '🧮 Contar billetes';
};

window.obtenerArqueoDenominaciones = function() {
    const detalle = {};
    let total = 0;
    DENOMINACIONES_MXN.forEach(d => {
        const el = document.getElementById(`denom_${String(d).replace('.', '_')}`);
        const cant = parseInt(el?.value, 10) || 0;
        if (cant > 0) {
            detalle[String(d)] = cant;
            total += cant * d;
        }
    });
    return { detalle, total: parseFloat(total.toFixed(2)) };
};

window.recalcularTotalCiego = function() {
    const { total } = window.obtenerArqueoDenominaciones();
    const el = document.getElementById('ciego_total');
    if (el) el.innerText = total.toFixed(2);
};

window.recalcularResultadoRapido = function() {
    const s = window.sesionCorteEnCurso;
    const esperado = window.calcularEsperadoSesion(s);
    const val = parseFloat(document.getElementById('rapido_contado')?.value);
    const box = document.getElementById('rapido_resultado');
    if (!box) return;

    if (isNaN(val)) {
        box.style.background = '#f1f3f5';
        box.style.color = '#333';
        box.innerText = 'Ingresa el monto contado';
        return;
    }

    const diff = parseFloat((val - esperado).toFixed(2));
    if (Math.abs(diff) < 0.01) {
        box.style.background = '#d1e7dd';
        box.style.color = '#0f5132';
        box.innerText = '✅ CUADRADO ($0.00)';
    } else if (diff < 0) {
        box.style.background = '#f8d7da';
        box.style.color = '#842029';
        box.innerText = `❌ FALTA $${Math.abs(diff).toFixed(2)}`;
    } else {
        box.style.background = '#fff3cd';
        box.style.color = '#664d03';
        box.innerText = `⚠️ SOBRA $${diff.toFixed(2)}`;
    }
};

window.cambiarModoCorte = function(modo) {
    window.modoCorteActual = modo;
    localStorage.setItem(window.CLAVE_MODO_CORTE, modo);

    ['rapido', 'ciego', 'guiado'].forEach(m => {
        const panel = document.getElementById(`panel_corte_${m}`);
        const tab = document.getElementById(`tab_modo_${m}`);
        if (panel) panel.style.display = (m === modo) ? 'block' : 'none';
        if (tab) tab.style.background = (m === modo) ? 'var(--p)' : '#666';
    });

    if (modo === 'guiado') window.irPasoGuiado(1);
    if (modo === 'ciego') window.recalcularTotalCiego();
    if (modo === 'rapido') window.recalcularResultadoRapido();
};

window.irPasoGuiado = function(paso) {
    [1, 2, 3].forEach(n => {
        const el = document.getElementById(`guiado_paso_${n}`);
        if (el) el.style.display = (n === paso) ? 'block' : 'none';
    });

    const s = window.sesionCorteEnCurso;
    if (!s) return;

    if (paso === 1) {
        const info = document.getElementById('guiado_info_retiros');
        if (info) {
            info.innerHTML =
                `Gastos registrados: <b>$${(parseFloat(s.total_gastos) || 0).toFixed(2)}</b><br>` +
                `Compras en efectivo: <b>$${(parseFloat(s.total_compras_efectivo) || 0).toFixed(2)}</b><br>` +
                `Ingresos extra: <b>$${(parseFloat(s.total_ingresos) || 0).toFixed(2)}</b>`;
        }
    } else if (paso === 3) {
        const esperado = window.calcularEsperadoSesion(s);
        const contado = parseFloat(document.getElementById('guiado_contado')?.value) || 0;
        const diff = parseFloat((contado - esperado).toFixed(2));
        const estadoTxt = Math.abs(diff) < 0.01 ? '✅ CUADRADO' : (diff < 0 ? `❌ FALTA $${Math.abs(diff).toFixed(2)}` : `⚠️ SOBRA $${diff.toFixed(2)}`);
        const res = document.getElementById('guiado_resumen_final');
        if (res) {
            res.innerHTML =
                `Efectivo esperado: <b>$${esperado.toFixed(2)}</b><br>` +
                `Efectivo contado: <b>$${contado.toFixed(2)}</b><br>` +
                `Resultado: <b>${estadoTxt}</b><br>` +
                `<hr style="margin:6px 0;">` +
                `Tarjetas: $${(parseFloat(s.total_tarjetas) || 0).toFixed(2)} | ` +
                `Transf.: $${(parseFloat(s.total_transferencias) || 0).toFixed(2)} | ` +
                `Créditos: $${(parseFloat(s.total_creditos) || 0).toFixed(2)}`;
        }
    }
};

window.abrirModalCorteModos = function(sesionExterna = null) {
    const s = sesionExterna || window.sesionCajaActual;
    if (!s) {
        alert('⚠️ No hay una sesión de caja abierta.');
        return;
    }
    window.sesionCorteEnCurso = s;

    window.fondoInicialOriginalCorte = parseFloat(s.monto_inicial) || 0;
    window.fondoInicialCorregido = false;

    const calcPanel = document.getElementById('rapido_calc_panel');
    if (calcPanel) calcPanel.style.display = 'none';
    const btnCalc = document.getElementById('btn_toggle_calc_rapido');
    if (btnCalc) btnCalc.innerText = '🧮 Contar billetes';

    const avisoFondo = document.getElementById('corte_fondo_anterior_aviso');
    if (avisoFondo) {
        avisoFondo.style.display = 'none';
        avisoFondo.innerText = '';
    }

    const elModalSuc = document.getElementById('modal_corte_sucursal');
    const elModalCaj = document.getElementById('modal_corte_cajero');
    if (elModalSuc) elModalSuc.innerText = s.sucursal || (typeof sucursalActual !== 'undefined' ? sucursalActual : '');
    if (elModalCaj) elModalCaj.innerText = s.cajero || (typeof usuarioActual !== 'undefined' ? usuarioActual : '');
    document.getElementById('corte_fondo').innerText = (parseFloat(s.monto_inicial) || 0).toFixed(2);

    const esperado = window.calcularEsperadoSesion(s);
    document.getElementById('rapido_esperado').innerText = esperado.toFixed(2);
    document.getElementById('rapido_contado').value = '';
    document.getElementById('guiado_contado').value = '';

    const boxDesglose = document.getElementById('corte_desglose_detalle');
    if (boxDesglose) boxDesglose.innerHTML = '';

    document.getElementById('rapido_resumen_extra').innerHTML =
        `Ventas efectivo: $${(parseFloat(s.total_ventas_efectivo) || 0).toFixed(2)}<br>` +
        `Ingresos extra: $${(parseFloat(s.total_ingresos) || 0).toFixed(2)}<br>` +
        `Gastos/retiros: -$${(parseFloat(s.total_gastos) || 0).toFixed(2)}<br>` +
        `Compras efectivo: -$${(parseFloat(s.total_compras_efectivo) || 0).toFixed(2)}<br>` +
        `Tarjetas: $${(parseFloat(s.total_tarjetas) || 0).toFixed(2)}<br>` +
        `Transferencias: $${(parseFloat(s.total_transferencias) || 0).toFixed(2)}<br>` +
        `Créditos: $${(parseFloat(s.total_creditos) || 0).toFixed(2)}`;

    let arq = s.arqueo_json;
    if (typeof arq === 'string') {
        try { arq = JSON.parse(arq); } catch (_) { arq = null; }
    }
    const origNum = arq ? parseFloat(arq.fondo_inicial_original) : NaN;
    if (arq && !isNaN(origNum)) {
        window.fondoInicialOriginalCorte = origNum;
        window.fondoInicialCorregido = true;
        if (avisoFondo) {
            avisoFondo.style.display = 'block';
            avisoFondo.innerText = `⚠️ Corregido por ${arq.fondo_corregido_por || 'Admin'}: antes $${origNum.toFixed(2)}`;
        }
    } else if (s.notas && s.notas.includes('[Fondo inicial corregido')) {
        const match = s.notas.match(/\[Fondo inicial corregido.*?\]/);
        if (match && avisoFondo) {
            avisoFondo.style.display = 'block';
            avisoFondo.innerText = `⚠️ ${match[0].replace(/[\[\]]/g, '')}`;
        }
    }

    const txtNotas = document.getElementById('corte_notas');
    if (txtNotas) txtNotas.value = s.notas || '';

    if (typeof window.construirGridDenominaciones === 'function') {
        window.construirGridDenominaciones();
    }
    if (typeof window.construirGridCalcRapido === 'function') {
        window.construirGridCalcRapido();
    }

    window.cambiarModoCorte(window.modoCorteActual || 'rapido');
    document.getElementById('modalCorteModos').style.display = 'block';
};

window.cerrarModalCorteModos = function() {
    const m = document.getElementById('modalCorteModos');
    if (m) m.style.display = 'none';
};

window.guardarCorteDeCaja = async function() {
    const s = window.sesionCorteEnCurso;
    if (!s) return;

    const modo = window.modoCorteActual || 'rapido';
    const esperado = window.calcularEsperadoSesion(s);
    let contado = 0;
    let arqueoJson = null;

    if (modo === 'rapido') {
        const val = parseFloat(document.getElementById('rapido_contado')?.value);
        if (isNaN(val)) return alert('⚠️ Ingresa el efectivo contado.');
        contado = val;
    } else if (modo === 'ciego') {
        const arq = window.obtenerArqueoDenominaciones();
        contado = arq.total;
        arqueoJson = { denominaciones: arq.detalle };
    } else if (modo === 'guiado') {
        const val = parseFloat(document.getElementById('guiado_contado')?.value);
        if (isNaN(val)) return alert('⚠️ Ingresa el efectivo contado en el Paso 2.');
        contado = val;
    }

    if (window.fondoInicialCorregido) {
        arqueoJson = {
            ...(arqueoJson || {}),
            fondo_inicial_original: window.fondoInicialOriginalCorte,
            fondo_inicial_corregido: parseFloat(s.monto_inicial) || 0
        };
    }

    contado = parseFloat(contado.toFixed(2));
    const diferencia = parseFloat((contado - esperado).toFixed(2));
    const notas = (document.getElementById('corte_notas')?.value || '').trim();
    const cerradaPor = (typeof usuarioActual !== 'undefined' && usuarioActual) ? usuarioActual : (s.cajero || 'Admin');
    const fechaCierreIso = new Date().toISOString();

    const reporteTexto = [
        `CORTE DE CAJA (${modo.toUpperCase()})`,
        `Sucursal: ${s.sucursal || ''}`,
        `Cajero: ${s.cajero || ''}`,
        `Cerrada por: ${cerradaPor}`,
        `Cierre: ${new Date().toLocaleString()}`,
        `--------------------------------`,
        `Fondo inicial:   $${(parseFloat(s.monto_inicial) || 0).toFixed(2)}`,
        window.fondoInicialCorregido ? `(Original: $${window.fondoInicialOriginalCorte.toFixed(2)})` : '',
        `Ventas efectivo: $${(parseFloat(s.total_ventas_efectivo) || 0).toFixed(2)}`,
        `Ingresos extra:  $${(parseFloat(s.total_ingresos) || 0).toFixed(2)}`,
        `Compras efec.:  -$${(parseFloat(s.total_compras_efectivo) || 0).toFixed(2)}`,
        `Gastos/retiros: -$${(parseFloat(s.total_gastos) || 0).toFixed(2)}`,
        `--------------------------------`,
        `ESPERADO:        $${esperado.toFixed(2)}`,
        `CONTADO:         $${contado.toFixed(2)}`,
        `DIFERENCIA:      $${diferencia.toFixed(2)}`,
        `--------------------------------`,
        `Tarjetas:        $${(parseFloat(s.total_tarjetas) || 0).toFixed(2)}`,
        `Transferencias:  $${(parseFloat(s.total_transferencias) || 0).toFixed(2)}`,
        `Créditos:        $${(parseFloat(s.total_creditos) || 0).toFixed(2)}`,
        notas ? `Notas: ${notas}` : ''
    ].filter(Boolean).join('\n');

    const payloadPB = {
        estado: 'cerrada',
        fecha_cierre: fechaCierreIso,
        monto_inicial: parseFloat(s.monto_inicial) || 0,
        efectivo_esperado: esperado,
        efectivo_contado: contado,
        diferencia_caja: diferencia,
        reporte_detallado: reporteTexto,
        cerrada_por: cerradaPor,
        modo_corte: modo,
        notas: notas,
        arqueo_json: arqueoJson
    };

    const btn = document.getElementById('btn_confirmar_corte_modos');
    if (btn) { btn.disabled = true; btn.innerText = '⏳ GUARDANDO...'; }

    try {
        if (typeof pb !== 'undefined' && navigator.onLine && s.id) {
            await pb.collection('cajas_sesiones').update(s.id, payloadPB, { requestKey: null });
        }

        if (window.sesionCajaActual && window.sesionCajaActual.id === s.id) {
            window.sesionCajaActual = null;
        }

        window.cerrarModalCorteModos();

        if (typeof window.imprimirTicketSistema === 'function') {
            await window.imprimirTicketSistema({
                sucursal: s.sucursal || 'MI NEGOCIO',
                detalles: `CORTE DE CAJA (${modo.toUpperCase()})`,
                fecha: new Date().toLocaleString(),
                cliente: `Cajero: ${s.cajero || ''}`,
                items: [
                    { cant: '', nombre: 'Esperado', importe: esperado },
                    { cant: '', nombre: 'Contado', importe: contado },
                    { cant: '', nombre: 'Diferencia', importe: diferencia }
                ],
                total: contado,
                metodo: `Cerrado por: ${cerradaPor}`,
                pagoCon: esperado,
                cambio: diferencia,
                atendio: cerradaPor,
                mensaje: notas || 'Corte guardado'
            }, () => alert(reporteTexto));
        } else {
            alert(reporteTexto);
        }
    } catch (e) {
        console.error('❌ Error al guardar corte:', e);
        alert('⚠️ No se pudo cerrar la caja en el servidor. Revisa tu conexión.');
    } finally {
        if (btn) { btn.disabled = false; btn.innerText = '✅ CERRAR E IMPRIMIR CORTE'; }
    }
};

window._cacheCortesAdmin = [];
window._cacheAbiertasAdmin = [];

window.obtenerNegocioIdAdmin = function() {
    return (typeof pb !== 'undefined' && pb.authStore && pb.authStore.model && pb.authStore.model.negocio_id)
        ? pb.authStore.model.negocio_id
        : (localStorage.getItem('pos_negocio_id_saas') || '');
};

window.abrirModalAdminCajas = function() {
    const hoy = new Date().toISOString().split('T')[0];
    const hace7 = new Date(Date.now() - 6 * 86400000).toISOString().split('T')[0];

    ['adm_hist_desde', 'adm_ana_desde'].forEach(id => { const el = document.getElementById(id); if (el && !el.value) el.value = hace7; });
    ['adm_hist_hasta', 'adm_ana_hasta'].forEach(id => { const el = document.getElementById(id); if (el && !el.value) el.value = hoy; });

    document.getElementById('modalAdminCajas').style.display = 'block';
    window.cambiarTabAdminCajas('abiertas');
};

window.cerrarModalAdminCajas = function() {
    const m = document.getElementById('modalAdminCajas');
    if (m) m.style.display = 'none';
};

window.cambiarTabAdminCajas = function(tab) {
    ['abiertas', 'historial', 'analisis'].forEach(t => {
        const panel = document.getElementById(`adm_panel_${t}`);
        const btn = document.getElementById(`adm_tab_${t}`);
        if (panel) panel.style.display = (t === tab) ? 'block' : 'none';
        if (btn) btn.style.background = (t === tab) ? 'var(--p)' : '#666';
    });

    if (tab === 'abiertas') window.cargarCajasAbiertasAdmin();
    if (tab === 'historial') window.cargarHistorialCortesAdmin();
    if (tab === 'analisis') window.cargarAnalisisCortesAdmin();
};

window.cargarCajasAbiertasAdmin = async function() {
    const grid = document.getElementById('adm_grid_abiertas');
    if (!grid) return;
    if (typeof pb === 'undefined' || !navigator.onLine) {
        grid.innerHTML = '<div style="color:#b02a37;">⚠️ Sin conexión al servidor.</div>';
        return;
    }

    grid.innerHTML = '<div style="color:#777;">⏳ Cargando cajas abiertas...</div>';
    try {
        const nid = window.obtenerNegocioIdAdmin();
        const filtro = nid ? `negocio_id = "${nid}" && estado = "abierta"` : `estado = "abierta"`;
        const lista = await pb.collection('cajas_sesiones').getFullList({
            filter: filtro,
            sort: '-fecha_apertura',
            requestKey: null
        });
        window._cacheAbiertasAdmin = lista;

        if (!lista.length) {
            grid.innerHTML = '<div style="color:#0f5132; background:#d1e7dd; padding:12px; border-radius:8px;">✅ No hay cajas abiertas en este momento.</div>';
            return;
        }

        grid.innerHTML = lista.map((s, idx) => {
            const esperado = (typeof window.calcularEsperadoSesion === 'function')
                ? window.calcularEsperadoSesion(s)
                : ((parseFloat(s.monto_inicial) || 0) + (parseFloat(s.total_ventas_efectivo) || 0) + (parseFloat(s.total_ingresos) || 0) - (parseFloat(s.total_compras_efectivo) || 0) - (parseFloat(s.total_gastos) || 0));
            const apertura = s.fecha_apertura ? new Date(s.fecha_apertura).toLocaleString() : '-';
            return `
                <div style="border:1px solid #dee2e6; border-radius:10px; padding:14px; background:#fff; box-shadow:0 1px 3px rgba(0,0,0,0.05);">
                    <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:6px;">
                        <b style="font-size:15px;">🟢 ${s.sucursal || 'Sucursal'}</b>
                        <span style="font-size:11px; background:#d1e7dd; color:#0f5132; padding:2px 8px; border-radius:10px; font-weight:bold;">ABIERTA</span>
                    </div>
                    <div style="font-size:13px; color:#444; line-height:1.5; margin-bottom:10px;">
                        Cajero: <b>${s.cajero || '-'}</b><br>
                        Apertura: ${apertura}<br>
                        Fondo: $${(parseFloat(s.monto_inicial) || 0).toFixed(2)}<br>
                        Efectivo estimado: <b style="color:#0b5ed7;">$${esperado.toFixed(2)}</b><br>
                        <span style="font-size:12px; color:#666;">
                            Tarj: $${(parseFloat(s.total_tarjetas) || 0).toFixed(2)} |
                            Transf: $${(parseFloat(s.total_transferencias) || 0).toFixed(2)} |
                            Créd: $${(parseFloat(s.total_creditos) || 0).toFixed(2)}
                        </span>
                    </div>
                    <button type="button" class="btn-final" style="margin:0; padding:8px; font-size:13px; width:100%;" onclick="cerrarCajaRemotaAdmin(${idx})">
                        🔒 Hacer corte y cerrar
                    </button>
                </div>
            `;
        }).join('');
    } catch (e) {
        console.error('❌ Error cargando cajas abiertas:', e);
        grid.innerHTML = '<div style="color:#b02a37;">⚠️ Error al consultar PocketBase.</div>';
    }
};

window.cerrarCajaRemotaAdmin = function(idx) {
    const s = window._cacheAbiertasAdmin[idx];
    if (!s) return;
    if (typeof window.abrirModalCorteModos === 'function') {
        window.abrirModalCorteModos(s);
    } else {
        alert('⚠️ Primero agrega el modal de corte (bloque 1).');
    }
};

window.cargarHistorialCortesAdmin = async function() {
    const tbody = document.getElementById('adm_tbody_historial');
    if (!tbody) return;
    if (typeof pb === 'undefined' || !navigator.onLine) {
        tbody.innerHTML = '<tr><td colspan="7" style="padding:12px; color:#b02a37; text-align:center;">⚠️ Sin conexión al servidor.</td></tr>';
        return;
    }

    tbody.innerHTML = '<tr><td colspan="7" style="padding:12px; color:#777; text-align:center;">⏳ Consultando historial...</td></tr>';
    try {
        const nid = window.obtenerNegocioIdAdmin();
        const desde = document.getElementById('adm_hist_desde')?.value;
        const hasta = document.getElementById('adm_hist_hasta')?.value;
        const sucF = (document.getElementById('adm_hist_sucursal')?.value || '').trim().toLowerCase();
        const cajF = (document.getElementById('adm_hist_cajero')?.value || '').trim().toLowerCase();
        const estF = document.getElementById('adm_hist_estado')?.value || 'todos';

        let partes = ['estado = "cerrada"'];
        if (nid) partes.push(`negocio_id = "${nid}"`);
        if (desde) partes.push(`fecha_cierre >= "${desde} 00:00:00"`);
        if (hasta) partes.push(`fecha_cierre <= "${hasta} 23:59:59"`);

        const lista = await pb.collection('cajas_sesiones').getFullList({
            filter: partes.join(' && '),
            sort: '-fecha_cierre',
            requestKey: null
        });

        const filtrada = lista.filter(s => {
            if (sucF && !(s.sucursal || '').toLowerCase().includes(sucF)) return false;
            if (cajF && !(s.cajero || '').toLowerCase().includes(cajF)) return false;
            const diff = parseFloat(s.diferencia_caja) || 0;
            if (estF === 'cuadrado' && Math.abs(diff) >= 0.01) return false;
            if (estF === 'faltante' && diff >= -0.01) return false;
            if (estF === 'sobrante' && diff <= 0.01) return false;
            return true;
        });

        window._cacheCortesAdmin = filtrada;
        if (!filtrada.length) {
            tbody.innerHTML = '<tr><td colspan="7" style="padding:12px; color:#777; text-align:center;">No se encontraron cortes con esos filtros.</td></tr>';
            return;
        }

        tbody.innerHTML = filtrada.map((s, idx) => {
            const diff = parseFloat(s.diferencia_caja) || 0;
            const colorDiff = Math.abs(diff) < 0.01 ? '#0f5132' : (diff < 0 ? '#842029' : '#664d03');
            const fechaTxt = s.fecha_cierre ? new Date(s.fecha_cierre).toLocaleString() : '-';
            return `
                <tr style="border-bottom:1px solid #eee;">
                    <td style="padding:8px;">${fechaTxt}</td>
                    <td style="padding:8px;">${s.sucursal || '-'}</td>
                    <td style="padding:8px;">${s.cajero || '-'}</td>
                    <td style="padding:8px; text-align:right;">$${(parseFloat(s.efectivo_esperado) || 0).toFixed(2)}</td>
                    <td style="padding:8px; text-align:right;">$${(parseFloat(s.efectivo_contado) || 0).toFixed(2)}</td>
                    <td style="padding:8px; text-align:right; font-weight:bold; color:${colorDiff};">$${diff.toFixed(2)}</td>
                    <td style="padding:8px; text-align:center; white-space:nowrap;">
                        <button type="button" onclick="verDetalleCorteAdmin(${idx})" style="padding:4px 8px; cursor:pointer; border:1px solid #ccc; border-radius:4px; background:#fff;">👁️</button>
                        <button type="button" onclick="reimprimirCorteAdmin(${idx})" style="padding:4px 8px; cursor:pointer; border:1px solid #0b5ed7; border-radius:4px; background:#eef6ff;">🖨️</button>
                    </td>
                </tr>
            `;
        }).join('');
    } catch (e) {
        console.error('❌ Error historial cortes:', e);
        tbody.innerHTML = '<tr><td colspan="7" style="padding:12px; color:#b02a37; text-align:center;">⚠️ Error al consultar PocketBase.</td></tr>';
    }
};

window.verDetalleCorteAdmin = function(idx) {
    const s = window._cacheCortesAdmin[idx];
    if (!s) return;
    alert(s.reporte_detallado || `Sucursal: ${s.sucursal}\nCajero: ${s.cajero}\nCerrada por: ${s.cerrada_por || '-'}\nModo: ${s.modo_corte || '-'}\nEsperado: $${(parseFloat(s.efectivo_esperado) || 0).toFixed(2)}\nContado: $${(parseFloat(s.efectivo_contado) || 0).toFixed(2)}\nDiferencia: $${(parseFloat(s.diferencia_caja) || 0).toFixed(2)}\nNotas: ${s.notas || 'Sin notas'}`);
};

window.reimprimirCorteAdmin = async function(idx) {
    const s = window._cacheCortesAdmin[idx];
    if (!s) return;
    if (typeof window.imprimirTicketSistema === 'function') {
        await window.imprimirTicketSistema({
            sucursal: s.sucursal || 'MI NEGOCIO',
            detalles: `REIMPRESIÓN CORTE (${(s.modo_corte || 'GRAL').toUpperCase()})`,
            fecha: s.fecha_cierre ? new Date(s.fecha_cierre).toLocaleString() : new Date().toLocaleString(),
            cliente: `Cajero: ${s.cajero || ''}`,
            items: [
                { cant: '', nombre: 'Esperado', importe: parseFloat(s.efectivo_esperado) || 0 },
                { cant: '', nombre: 'Contado', importe: parseFloat(s.efectivo_contado) || 0 },
                { cant: '', nombre: 'Diferencia', importe: parseFloat(s.diferencia_caja) || 0 }
            ],
            total: parseFloat(s.efectivo_contado) || 0,
            metodo: `Cerró: ${s.cerrada_por || s.cajero || 'Admin'}`,
            pagoCon: parseFloat(s.efectivo_esperado) || 0,
            cambio: parseFloat(s.diferencia_caja) || 0,
            atendio: s.cerrada_por || 'Admin',
            mensaje: s.notas || 'Copia de corte'
        }, () => window.verDetalleCorteAdmin(idx));
    } else {
        window.verDetalleCorteAdmin(idx);
    }
};

window.cargarAnalisisCortesAdmin = async function() {
    const kpis = document.getElementById('adm_ana_kpis');
    const cajerosBox = document.getElementById('adm_ana_cajeros');
    const alertasBox = document.getElementById('adm_ana_alertas');
    if (!kpis || !cajerosBox || !alertasBox) return;

    if (typeof pb === 'undefined' || !navigator.onLine) {
        kpis.innerHTML = '<div style="color:#b02a37;">⚠️ Sin conexión al servidor.</div>';
        return;
    }

    try {
        const nid = window.obtenerNegocioIdAdmin();
        const desde = document.getElementById('adm_ana_desde')?.value;
        const hasta = document.getElementById('adm_ana_hasta')?.value;
        const umbral = parseFloat(document.getElementById('adm_ana_umbral')?.value) || 50;

        let partes = ['estado = "cerrada"'];
        if (nid) partes.push(`negocio_id = "${nid}"`);
        if (desde) partes.push(`fecha_cierre >= "${desde} 00:00:00"`);
        if (hasta) partes.push(`fecha_cierre <= "${hasta} 23:59:59"`);

        const lista = await pb.collection('cajas_sesiones').getFullList({
            filter: partes.join(' && '),
            sort: '-fecha_cierre',
            requestKey: null
        });

        let totEf = 0, totTar = 0, totTra = 0, totCre = 0, totDiff = 0;
        const porCajero = {};
        const alertas = [];

        lista.forEach(s => {
            totEf += parseFloat(s.total_ventas_efectivo) || 0;
            totTar += parseFloat(s.total_tarjetas) || 0;
            totTra += parseFloat(s.total_transferencias) || 0;
            totCre += parseFloat(s.total_creditos) || 0;
            const d = parseFloat(s.diferencia_caja) || 0;
            totDiff += d;

            const caj = s.cajero || 'Sin cajero';
            if (!porCajero[caj]) porCajero[caj] = { cortes: 0, diffAcum: 0, faltantes: 0 };
            porCajero[caj].cortes += 1;
            porCajero[caj].diffAcum += d;
            if (d < -0.01) porCajero[caj].faltantes += 1;

            if (Math.abs(d) >= umbral) {
                alertas.push(`• <b>${caj}</b> (${s.sucursal || '-'}, ${s.fecha_cierre ? new Date(s.fecha_cierre).toLocaleDateString() : '-'}): diferencia de <b>$${d.toFixed(2)}</b>`);
            }
        });

        const totalVentas = totEf + totTar + totTra + totCre;
        kpis.innerHTML = `
            <div style="background:#eef6ff; padding:12px; border-radius:8px;">
                <div style="font-size:12px; color:#555;">Venta total (${lista.length} cortes)</div>
                <div style="font-size:20px; font-weight:900; color:#0b5ed7;">$${totalVentas.toFixed(2)}</div>
            </div>
            <div style="background:#f8f9fa; padding:12px; border-radius:8px;">
                <div style="font-size:12px; color:#555;">Efectivo / Tarjeta</div>
                <div style="font-size:15px; font-weight:bold;">$${totEf.toFixed(2)} / $${totTar.toFixed(2)}</div>
            </div>
            <div style="background:#f8f9fa; padding:12px; border-radius:8px;">
                <div style="font-size:12px; color:#555;">Transf. / Crédito</div>
                <div style="font-size:15px; font-weight:bold;">$${totTra.toFixed(2)} / $${totCre.toFixed(2)}</div>
            </div>
            <div style="background:${totDiff < -0.01 ? '#f8d7da' : '#d1e7dd'}; padding:12px; border-radius:8px;">
                <div style="font-size:12px; color:#333;">Diferencia acumulada</div>
                <div style="font-size:20px; font-weight:900; color:${totDiff < -0.01 ? '#842029' : '#0f5132'};">$${totDiff.toFixed(2)}</div>
            </div>
        `;

        const filasCaj = Object.entries(porCajero).map(([nom, st]) =>
            `<div style="display:flex; justify-content:space-between; padding:6px 0; border-bottom:1px solid #eee; font-size:13px;">
                <span><b>${nom}</b> (${st.cortes} cortes, ${st.faltantes} con faltante)</span>
                <b style="color:${st.diffAcum < -0.01 ? '#842029' : '#0f5132'};">$${st.diffAcum.toFixed(2)}</b>
            </div>`
        ).join('');
        cajerosBox.innerHTML = `<h4 style="margin:0 0 8px;">Resumen por cajero</h4>${filasCaj || '<div style="color:#777; font-size:13px;">Sin datos en el periodo.</div>'}`;

        alertasBox.innerHTML = `<h4 style="margin:0 0 8px; color:#842029;">⚠️ Alertas (diferencia ≥ $${umbral.toFixed(2)})</h4>` +
            (alertas.length ? `<div style="font-size:13px; line-height:1.6;">${alertas.join('<br>')}</div>` : '<div style="color:#0f5132; font-size:13px;">✅ Sin diferencias grandes en este periodo.</div>');
    } catch (e) {
        console.error('❌ Error en análisis de cortes:', e);
        kpis.innerHTML = '<div style="color:#b02a37;">⚠️ Error al generar análisis.</div>';
    }
};

window.cerrarCajaRemotaAdmin = function(idx) {
    const s = window._cacheAbiertasAdmin[idx];
    if (!s) {
        alert('⚠️ No se encontró la sesión seleccionada.');
        return;
    }
    const modalAdm = document.getElementById('modalAdminCajas');
    if (modalAdm) modalAdm.style.display = 'none';

    if (typeof window.abrirModalCorteModos === 'function') {
        window.abrirModalCorteModos(s);
    } else {
        alert('⚠️ Primero agrega el modal de corte (bloque 1).');
    }
};

window.verDesgloseSesionCorte = async function() {
    const s = window.sesionCorteEnCurso;
    const box = document.getElementById('corte_desglose_detalle');
    if (!s || !box) return;

    box.innerHTML = '<div style="color:#666;">⏳ Cargando gastos, retiros e ingresos...</div>';

    const coleccionesGastos = ['gastos', 'movimientos_caja', 'caja_movimientos', 'egresos', 'retiros'];
    const coleccionesCompras = ['compras'];
    const nid = (typeof window.obtenerNegocioIdAdmin === 'function')
        ? window.obtenerNegocioIdAdmin()
        : (localStorage.getItem('pos_negocio_id_saas') || localStorage.getItem('pos_negocio_id') || '');

    const idsSesion = new Set(
        [s.id, s.id_sesion_caja, s.doc_id]
            .map(v => String(v || '').trim())
            .filter(Boolean)
    );
    const fechaCorte = String(s.fecha || s.fecha_apertura || '').slice(0, 10);
    const sucCorte = String(s.sucursal || '').trim().toLowerCase();

    const extraerIdSesion = (r, d) => String(
        d.id_sesion_caja || r.id_sesion_caja ||
        d.sesion_id || d.id_turno || d.turno_id || d.caja_sesion_id || ''
    ).trim();

    const mapaMovs = new Map();
    const agregarMov = (col, r, esCompra = false, esRespaldoFecha = false) => {
        const d = (r && r.data && typeof r.data === 'object') ? r.data : (r || {});
        const idSes = extraerIdSesion(r, d);
        const docKey = String(d.doc_id || r.doc_id || d.id || r.id || '').trim();
        const montoRaw = esCompra ? (d.total ?? d.monto ?? 0) : (d.monto ?? d.total ?? 0);
        const monto = parseFloat(montoRaw) || 0;
        if (monto === 0 && !d.concepto && !d.motivo && !d.proveedor) return;

        const fechaMov = String(d.fecha || r.created || '').slice(0, 10);
        const sucMov = String(d.sucursal || '').trim().toLowerCase();
        const tipo = esCompra ? 'Compra' : (d.tipo || col);
        const concepto = esCompra
            ? (d.proveedor || d.concepto || d.nota || 'Compra en efectivo')
            : (d.concepto || d.motivo || d.descripcion || d.detalle || 'Sin concepto');
        const hora = d.hora || (r.created ? new Date(r.created).toLocaleTimeString() : '');
        const esIngreso = !esCompra && /ingreso|entrada|abono/i.test(String(tipo));

        const key = docKey || `${col}|${fechaMov}|${hora}|${concepto}|${monto}`;
        const previo = mapaMovs.get(key);
        if (previo && !previo.esRespaldoFecha) return;

        mapaMovs.set(key, {
            tipo,
            concepto,
            hora,
            monto,
            esIngreso,
            fechaMov,
            sucMov,
            idSes,
            esRespaldoFecha
        });
    };

    try {
        // 1. Nube (PocketBase): traer por negocio/fecha si es posible y filtrar en cliente para evitar fallos de schema
        if (typeof pb !== 'undefined' && navigator.onLine && idsSesion.size > 0) {
            const cols = [
                ...coleccionesGastos.map(c => ({ col: c, esCompra: false })),
                ...coleccionesCompras.map(c => ({ col: c, esCompra: true }))
            ];

            for (const { col, esCompra } of cols) {
                try {
                    const filtros = [];
                    if (nid) filtros.push(`negocio_id = "${String(nid).replace(/"/g, '\\"')}"`);
                    if (fechaCorte) filtros.push(`created >= "${fechaCorte} 00:00:00"`);

                    const recs = await pb.collection(col).getFullList({
                        ...(filtros.length ? { filter: filtros.join(' && ') } : {}),
                        sort: '-created',
                        requestKey: null
                    });

                    for (const r of recs) {
                        const d = (r.data && typeof r.data === 'object') ? r.data : r;
                        const idSes = extraerIdSesion(r, d);
                        if (idsSesion.has(idSes)) {
                            agregarMov(col, r, esCompra, false);
                        }
                    }
                } catch (_) {}
            }
        }

        // 2. Respaldo local (IndexedDB): siempre revisar por si hay offline o aún no subió
        if (window.dbLocal) {
            const cols = [
                ...coleccionesGastos.map(c => ({ col: c, esCompra: false })),
                ...coleccionesCompras.map(c => ({ col: c, esCompra: true }))
            ];
            for (const { col, esCompra } of cols) {
                const tbl = dbLocal[col];
                if (!tbl || typeof tbl.toArray !== 'function') continue;
                const rows = await tbl.toArray().catch(() => []);
                for (const r of rows) {
                    const d = (r && r.data && typeof r.data === 'object') ? r.data : r;
                    const idSes = extraerIdSesion(r, d);
                    if (idsSesion.has(idSes)) {
                        agregarMov(col, r, esCompra, false);
                    }
                }
            }
        }

        let movimientos = Array.from(mapaMovs.values());
        let modoRespaldo = false;

        // 3. Si no hay ligados por id_sesion_caja, buscar por fecha + sucursal (sin mezclar con otros turnos si se puede)
        if (!movimientos.length && fechaCorte && window.dbLocal) {
            for (const col of coleccionesGastos) {
                const tbl = dbLocal[col];
                if (!tbl || typeof tbl.toArray !== 'function') continue;
                const rows = await tbl.toArray().catch(() => []);
                for (const r of rows) {
                    const d = (r && r.data && typeof r.data === 'object') ? r.data : r;
                    const fMov = String(d.fecha || r.created || '').slice(0, 10);
                    const sMov = String(d.sucursal || '').trim().toLowerCase();
                    if (fMov === fechaCorte && (!sucCorte || !sMov || sMov === sucCorte)) {
                        agregarMov(col, r, false, true);
                    }
                }
            }
            movimientos = Array.from(mapaMovs.values());
            modoRespaldo = movimientos.length > 0;
        }

        if (!movimientos.length) {
            box.innerHTML = `<div style="color:#777; padding:6px;">No se encontraron gastos, retiros ni compras ligados a este <b>id_sesion_caja</b> (${Array.from(idsSesion).join(', ') || 'sin ID'}).</div>`;
            return;
        }

        const filas = movimientos.map(m => {
            const color = m.esIngreso ? '#0f5132' : '#842029';
            const signo = m.esIngreso ? '+' : '-';
            const tagSinLiga = m.esRespaldoFecha
                ? ' <span style="font-size:10px; color:#856404; background:#fff3cd; padding:1px 5px; border-radius:4px;">sin id_sesion_caja</span>'
                : '';
            return `
                <div style="display:flex; justify-content:space-between; align-items:center; padding:5px 0; border-bottom:1px dashed #ddd;">
                    <div>
                        <span style="font-weight:bold; color:${color};">[${m.tipo}]</span>
                        <span>${m.concepto}</span>${tagSinLiga}
                        <div style="font-size:10px; color:#666;">${m.fechaMov || ''} ${m.hora}</div>
                    </div>
                    <b style="color:${color}; white-space:nowrap;">${signo}$${Math.abs(m.monto).toFixed(2)}</b>
                </div>
            `;
        }).join('');

        const aviso = modoRespaldo
            ? '<div style="background:#fff3cd; color:#664d03; padding:6px 8px; border-radius:6px; margin-bottom:6px; font-size:12px;">Mostrando movimientos de la fecha/sucursal sin <b>id_sesion_caja</b> ligado.</div>'
            : `<div style="background:#f1f3f5; padding:6px 8px; border-radius:6px; margin-bottom:6px;">Movimientos encontrados: <b>${movimientos.length}</b></div>`;

        box.innerHTML = `${aviso}${filas}`;
    } catch (e) {
        console.error('❌ Error cargando gastos/movimientos:', e);
        box.innerHTML = '<div style="color:#b02a37;">⚠️ No se pudo cargar el desglose.</div>';
    }
};

window.corregirFondoInicialCorte = async function() {
    const s = window.sesionCorteEnCurso;
    if (!s) return;

    const original = (typeof window.fondoInicialOriginalCorte === 'number')
        ? window.fondoInicialOriginalCorte
        : (parseFloat(s.monto_inicial) || 0);
    const actual = parseFloat(s.monto_inicial) || 0;

    const entrada = prompt(
        `Ingresa el Fondo Inicial correcto:\n(Original capturado por el cajero: $${original.toFixed(2)})`,
        actual.toFixed(2)
    );
    if (entrada === null) return; // Canceló

    const nuevoMonto = parseFloat(entrada);
    if (isNaN(nuevoMonto) || nuevoMonto < 0) {
        return alert('⚠️ Ingresa un monto numérico válido (0 o mayor).');
    }

    const nuevoMontoFijo = parseFloat(nuevoMonto.toFixed(2));
    const cambioReal = Math.abs(nuevoMontoFijo - actual) > 0.001;
    if (!cambioReal) return;

    const quienCorrigio = (typeof usuarioActual !== 'undefined' && usuarioActual)
        ? usuarioActual
        : (s.cajero || 'Admin');
    const fechaHoraTxt = new Date().toLocaleString();

    // 1. Preparar nota de auditoría (sin borrar lo que ya estaba escrito)
    const sello = `[Fondo inicial corregido por ${quienCorrigio} el ${fechaHoraTxt}: antes $${original.toFixed(2)} -> ahora $${nuevoMontoFijo.toFixed(2)}]`;
    const txtNotas = document.getElementById('corte_notas');
    const baseNotas = (txtNotas ? txtNotas.value : (s.notas || ''))
        .replace(/\[Fondo inicial corregido.*?\]/g, '')
        .trim();
    const notasActualizadas = baseNotas ? `${baseNotas}\n${sello}` : sello;

    // 2. Preparar historial dentro de arqueo_json
    const arqActual = (s.arqueo_json && typeof s.arqueo_json === 'object') ? s.arqueo_json : {};
    const historialCambios = Array.isArray(arqActual.correcciones_fondo) ? arqActual.correcciones_fondo : [];
    historialCambios.push({
        por: quienCorrigio,
        fecha: new Date().toISOString(),
        antes: actual,
        despues: nuevoMontoFijo
    });
    const nuevoArqueoJson = {
        ...arqActual,
        fondo_inicial_original: arqActual.fondo_inicial_original ?? original,
        fondo_inicial_corregido: nuevoMontoFijo,
        fondo_corregido_por: quienCorrigio,
        correcciones_fondo: historialCambios
    };

    if (Array.isArray(window._cacheAbiertasAdmin)) {
    const i = window._cacheAbiertasAdmin.findIndex(x => x.id === s.id);
    if (i >= 0) {
        window._cacheAbiertasAdmin[i].monto_inicial = nuevoMontoFijo;
        window._cacheAbiertasAdmin[i].notas = notasActualizadas;
        window._cacheAbiertasAdmin[i].arqueo_json = nuevoArqueoJson;
    }
}

    // 3. Guardar inmediatamente en PocketBase aunque la caja siga abierta
    if (typeof pb !== 'undefined' && navigator.onLine && s.id) {
        try {
            await pb.collection('cajas_sesiones').update(s.id, {
                monto_inicial: nuevoMontoFijo,
                notas: notasActualizadas,
                arqueo_json: nuevoArqueoJson
            }, { requestKey: null });
        } catch (e) {
            console.error('❌ Error al guardar corrección de fondo inicial:', e);
            return alert('⚠️ No se pudo guardar la corrección en el servidor. Revisa tu conexión.');
        }
    }

    // 4. Actualizar estado en memoria y caché local
    s.monto_inicial = nuevoMontoFijo;
    s.notas = notasActualizadas;
    s.arqueo_json = nuevoArqueoJson;
    window.fondoInicialCorregido = (Math.abs(s.monto_inicial - original) > 0.001);

    if (window.sesionCajaActual && window.sesionCajaActual.id === s.id) {
        window.sesionCajaActual.monto_inicial = nuevoMontoFijo;
        window.sesionCajaActual.notas = notasActualizadas;
        window.sesionCajaActual.arqueo_json = nuevoArqueoJson;
    }

    // 5. Refrescar UI del modal
    const elFondo = document.getElementById('corte_fondo');
    if (elFondo) elFondo.innerText = nuevoMontoFijo.toFixed(2);

    const elEsp = document.getElementById('rapido_esperado');
    if (elEsp) elEsp.innerText = window.calcularEsperadoSesion(s).toFixed(2);

    const aviso = document.getElementById('corte_fondo_anterior_aviso');
    if (aviso) {
        aviso.style.display = 'block';
        aviso.innerText = `⚠️ Corregido por ${quienCorrigio}: antes $${original.toFixed(2)}`;
    }

    if (txtNotas) txtNotas.value = notasActualizadas;
    if (typeof window.recalcularResultadoRapido === 'function') window.recalcularResultadoRapido();
    if (window.modoCorteActual === 'guiado' && typeof window.irPasoGuiado === 'function') {
        window.irPasoGuiado(3);
    }

    alert(`✅ Fondo inicial actualizado a $${nuevoMontoFijo.toFixed(2)} y guardado (por ${quienCorrigio}).`);
};
window.construirGridCalcRapido = function() {
    const grid = document.getElementById('rapido_grid_denominaciones');
    if (!grid) return;
    const denoms = window.DENOMINACIONES_MXN || [1000, 500, 200, 100, 50, 20, 10, 5, 2, 1, 0.5];
    grid.innerHTML = denoms.map((d, idx) => {
        const id = `rdenom_${String(d).replace('.', '_')}`;
        const label = d >= 20 ? `💵 $${d}` : `🪙 $${d}`;
        return `
            <div style="display:flex; align-items:center; justify-content:space-between; background:#fff; padding:5px 8px; border-radius:6px; border:1px solid #e5e5e5;">
                <span style="font-weight:bold; font-size:12px;">${label}</span>
                <input type="number" id="${id}" min="0" step="1" placeholder="0"
                    oninput="recalcularCalcRapido()"
                    onkeydown="saltarDenominacionRapido(event, ${idx})"
                    style="width:58px; padding:4px; text-align:center; border:1px solid #ccc; border-radius:4px;">
            </div>
        `;
    }).join('');
};

window.saltarDenominacionRapido = function(e, idx) {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    const denoms = window.DENOMINACIONES_MXN || [1000, 500, 200, 100, 50, 20, 10, 5, 2, 1, 0.5];
    const siguiente = denoms[idx + 1];
    if (siguiente !== undefined) {
        const elSig = document.getElementById(`rdenom_${String(siguiente).replace('.', '_')}`);
        if (elSig) { elSig.focus(); elSig.select(); }
    } else {
        window.aplicarCalcRapido();
    }
};

window.toggleCalcRapido = function() {
    const panel = document.getElementById('rapido_calc_panel');
    const btn = document.getElementById('btn_toggle_calc_rapido');
    if (!panel) return;
    const abrir = panel.style.display === 'none';
    if (abrir) {
        if (!document.getElementById('rapido_grid_denominaciones')?.children.length) {
            window.construirGridCalcRapido();
        }
        panel.style.display = 'block';
        if (btn) btn.innerText = '✖ Ocultar calculadora';
        const denoms = window.DENOMINACIONES_MXN || [1000, 500, 200, 100, 50, 20, 10, 5, 2, 1, 0.5];
        const primero = document.getElementById(`rdenom_${String(denoms[0]).replace('.', '_')}`);
        if (primero) setTimeout(() => primero.focus(), 50);
    } else {
        panel.style.display = 'none';
        if (btn) btn.innerText = '🧮 Contar billetes';
    }
};

window.recalcularCalcRapido = function() {
    const denoms = window.DENOMINACIONES_MXN || [1000, 500, 200, 100, 50, 20, 10, 5, 2, 1, 0.5];
    let total = 0;
    denoms.forEach(d => {
        const el = document.getElementById(`rdenom_${String(d).replace('.', '_')}`);
        const cant = parseInt(el?.value, 10) || 0;
        if (cant > 0) total += cant * d;
    });
    const elTotal = document.getElementById('rapido_calc_total');
    if (elTotal) elTotal.innerText = total.toFixed(2);
    return parseFloat(total.toFixed(2));
};

window.limpiarCalcRapido = function() {
    const denoms = window.DENOMINACIONES_MXN || [1000, 500, 200, 100, 50, 20, 10, 5, 2, 1, 0.5];
    denoms.forEach(d => {
        const el = document.getElementById(`rdenom_${String(d).replace('.', '_')}`);
        if (el) el.value = '';
    });
    window.recalcularCalcRapido();
};

window.aplicarCalcRapido = function() {
    const total = window.recalcularCalcRapido();
    const input = document.getElementById('rapido_contado');
    if (input) input.value = total.toFixed(2);
    if (typeof window.recalcularResultadoRapido === 'function') window.recalcularResultadoRapido();
    const panel = document.getElementById('rapido_calc_panel');
    const btn = document.getElementById('btn_toggle_calc_rapido');
    if (panel) panel.style.display = 'none';
    if (btn) btn.innerText = '🧮 Contar billetes';
};
window.construirGridDenominaciones = function() {
    const grid = document.getElementById('grid_denominaciones') || document.getElementById('ciego_grid_denominaciones');
    if (!grid) return;
    const denoms = window.DENOMINACIONES_MXN || [1000, 500, 200, 100, 50, 20, 10, 5, 2, 1, 0.5];
    grid.innerHTML = denoms.map(d => {
        const id = `denom_${String(d).replace('.', '_')}`;
        const label = d >= 20 ? `💵 $${d}` : `🪙 $${d}`;
        return `
            <div style="display:flex; align-items:center; justify-content:space-between; background:#fff; padding:5px 8px; border-radius:6px; border:1px solid #e5e5e5;">
                <span style="font-weight:bold; font-size:12px;">${label}</span>
                <input type="number" id="${id}" min="0" step="1" placeholder="0"
                    oninput="if (typeof window.actualizarTotalCiego === 'function') window.actualizarTotalCiego();"
                    style="width:58px; padding:4px; text-align:center; border:1px solid #ccc; border-radius:4px;">
            </div>
        `;
    }).join('');
};
// Termina el bloque de cortes de caja



window.auditarCapacidadSaaS = async function() {
    console.log("🔍 Iniciando escaneo de capacidad de VENTAS en la nube...");
    const LIMITE_VENTAS = 15000; 
    
    try {
        let negocios = await pb.collection('users').getFullList({ requestKey: null });
        let abusosDetectados = [];

        for (let negocio of negocios) {
            let idNegocio = negocio.negocio_id;
            if (!idNegocio) continue;

            try {
                let ventas = await pb.collection('ventas').getList(1, 1, {
                    filter: `negocio_id='${idNegocio}'`,
                    requestKey: null
                });

                if (ventas.totalItems > LIMITE_VENTAS) {
                    abusosDetectados.push({
                        nombre: negocio.name || "Sin Nombre",
                        contacto: negocio.email || "Sin Correo",
                        total_ventas: ventas.totalItems,
                        motivo: "Exceso de transacciones en la nube"
                    });
                }
            } catch (errVentas) {
                console.warn(`⚠️ No se pudieron leer las ventas del negocio: ${idNegocio}`);
            }
        }

        if (abusosDetectados.length > 0) {
            console.table(abusosDetectados);
            alert(`⚠️ Se detectaron ${abusosDetectados.length} negocios que superan el límite de ventas. Revisa la consola.`);
        } else {
            alert("✅ Todos los clientes están operando dentro de los límites permitidos.");
        }

    } catch (error) {
        console.error("❌ Error maestro al auditar capacidad:", error);
    }
};
