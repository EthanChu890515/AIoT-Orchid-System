import { NextResponse } from 'next/server';
import clientPromise from '@/lib/mongodb';

export async function GET(
    request: Request,
    context: { params: Promise<{ collectionId: string }> }
) {
    try {
        // 在 Next.js 15 中，params 是 Promise，需要等待解析
        const params = await context.params;
        const client = await clientPromise;
        const db = client.db('IoT');

        // 從 URL 參數獲取 collection 名稱
        const collectionName = params.collectionId;

        // 更新有效的 collection 名稱列表
        const validCollections = [
            'm2m_kyle_new_10',  // 對照上
            'm2m_kyle_new_9',   // 實驗上
            'm2m_kyle_new_6',   // 實驗內
            'm2m_kyle_new_11',  // 實驗內
            'm2m_kyle_new_8'    // 對照內
        ];

        if (!validCollections.includes(collectionName)) {
            return NextResponse.json(
                { error: `Invalid collection: ${collectionName}` },
                { status: 404 }
            );
        }

        const collection = db.collection(collectionName);

        // 根據不同的 collection 設定不同的起始日期
        let startDate: Date;
        if (['m2m_kyle_new_10', 'm2m_kyle_new_9', 'm2m_kyle_new_8', 'm2m_kyle_new_11'].includes(collectionName)) {
            // 感測器 10, 9, 8, 11 從 2025/11/11 開始
            startDate = new Date('2025-11-11T00:00:00.000Z');
        } else {
            // 感測器 6 從 2025/11/01 開始
            startDate = new Date('2025-11-01T00:00:00.000Z');
        }

        const sensorData = await collection
            .find({
                timestamp: { $gte: startDate.toISOString() }
            })
            .sort({ timestamp: 1 })
            .toArray();

        // 判斷是否為 sensor 6（使用 co2 而非 eco2）
        const isSensor6 = collectionName === 'm2m_kyle_new_6';

        // 處理數據格式
        const processedData = sensorData.map(item => {
            const baseData = {
                timestamp: item.timestamp,
                temperature: typeof item.temperature === 'number' ?
                    item.temperature :
                    (item.temperature ? parseFloat(item.temperature as string) : 0),
                humidity: typeof item.humidity === 'number' ?
                    item.humidity :
                    (item.humidity ? parseFloat(item.humidity as string) : 0),
                light: typeof item.light === 'number' ?
                    item.light :
                    (item.light ? parseFloat(item.light as string) : 0),
            };

            // sensor 6 使用 co2，其他使用 eco2
            if (isSensor6) {
                return {
                    ...baseData,
                    co2: typeof item.co2 === 'number' ?
                        item.co2 :
                        (item.co2 ? parseFloat(item.co2 as string) : 400),
                };
            } else {
                return {
                    ...baseData,
                    eco2: typeof item.eco2 === 'number' ?
                        item.eco2 :
                        (item.eco2 ? parseFloat(item.eco2 as string) : 400),
                };
            }
        });

        return NextResponse.json(processedData);
    } catch (error) {
        // 需要等待 params 解析才能在錯誤處理中使用
        const params = await context.params;
        console.error(`Database connection error for collection ${params.collectionId}:`, error);

        const errorMessage = error instanceof Error ? error.message : 'Unknown error occurred';

        return NextResponse.json(
            { error: 'Failed to fetch sensor data', details: errorMessage, collection: params.collectionId },
            { status: 500 }
        );
    }
}