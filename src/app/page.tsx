"use client";

import React, { useState, useEffect, useCallback } from "react";
import Link from "next/link";
import {
    ComposedChart,
    Line,
    Area,
    XAxis,
    YAxis,
    CartesianGrid,
    Tooltip,
    Legend,
    ResponsiveContainer,
    LineChart,
    Bar,
    BarChart
} from "recharts";
import { X, ChevronDown, Download, LayoutDashboard, BrainCircuit } from "lucide-react";

// 定義數據類型
interface SensorData {
    timestamp: string;
    temperature: number | null;
    humidity: number | null;
    eco2?: number | null;
    co2?: number | null;
    light: number | null;
    displayTimestamp?: string;
    adjustedTimestamp?: string;
}

interface AgriculturalData {
    date: string;
    displayDate: string;
    min: number;
    max: number;
    avg: number;
    rawData: SensorData[];
}

// 新增 DLI 數據類型
interface DailyDLI {
    date: string;
    displayDate: string;
    dli: number;
    lightHours: number;
    avgLux: number;
    maxLux: number;
    dataPoints: number;
    rawData: SensorData[];
}

interface ChartConfig {
    dataKey: string;
    label: string;
    color: string;
}

// 🔥 感測器配置 (已改回原本的設定)
const SENSOR_CONFIGS = {
    10: { id: "m2m_kyle_new_10", name: "對照上", usesCO2: false },
    9: { id: "m2m_kyle_new_9", name: "實驗上", usesCO2: false },
    6: { id: "m2m_kyle_new_6", name: "實驗內-6", usesCO2: true },
    11: { id: "m2m_kyle_new_11", name: "實驗內-11", usesCO2: false },
    8: { id: "m2m_kyle_new_8", name: "對照內", usesCO2: false }
};

// 🔥 實驗上的感測器選項 (已改回原本的設定)
const EXPERIMENT_TOP_SENSORS = [9];

// 🔥 實驗內的感測器選項 (已改回原本的設定)
const EXPERIMENT_INNER_SENSORS = [6, 11];

// 最早可選日期
const EARLIEST_DATE = "2025-09-08";

// 統一的時區轉換函數：UTC -> UTC+8
const convertToTaiwanTime = (utcTimestamp: string): Date => {
    const utcDate = new Date(utcTimestamp);
    return new Date(utcDate.getTime() + (8 * 60 * 60 * 1000));
};

// 格式化為台灣時間字串（YYYY-MM-DD）
const formatTaiwanDate = (utcTimestamp: string): string => {
    const taiwanTime = convertToTaiwanTime(utcTimestamp);
    return taiwanTime.toISOString().split('T')[0];
};

// 格式化為台灣時間字串（YYYY-MM-DD HH:mm:ss）
const formatTaiwanDateTime = (utcTimestamp: string): string => {
    const taiwanTime = convertToTaiwanTime(utcTimestamp);
    return taiwanTime.toISOString().replace('T', ' ').replace(/\.\d+Z$/, '');
};

// 格式化為顯示用的台灣時間（YYYY/MM/DD HH:mm）
const formatTaiwanDisplayTime = (utcTimestamp: string): string => {
    const taiwanTime = convertToTaiwanTime(utcTimestamp);
    const year = taiwanTime.getUTCFullYear();
    const month = String(taiwanTime.getUTCMonth() + 1).padStart(2, '0');
    const day = String(taiwanTime.getUTCDate()).padStart(2, '0');
    const hour = String(taiwanTime.getUTCHours()).padStart(2, '0');
    const minute = String(taiwanTime.getUTCMinutes()).padStart(2, '0');
    return `${year}/${month}/${day} ${hour}:${minute}`;
};

// DLI 計算函數（修正版本）
const calculateDLI = (sensorData: SensorData[]): DailyDLI[] => {
    if (!sensorData || sensorData.length === 0) return [];

    // 按日期分組（使用台灣時間日期）
    const groupedByDate: { [key: string]: SensorData[] } = {};

    sensorData.forEach(item => {
        if (!item.timestamp || item.light === null || item.light < 0) return;

        const dateKey = formatTaiwanDate(item.timestamp);

        if (!groupedByDate[dateKey]) {
            groupedByDate[dateKey] = [];
        }
        groupedByDate[dateKey].push(item);
    });

    // 計算每日 DLI
    const dliData = Object.keys(groupedByDate).map(dateKey => {
        const dayData = groupedByDate[dateKey].sort((a, b) =>
            new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime()
        );

        let totalDLI = 0;
        let lightHours = 0;
        const luxValues: number[] = [];

        // 修正：從第 2 筆數據開始計算（i = 1），使用當前數據點到前一個數據點的時間差
        for (let i = 1; i < dayData.length; i++) {
            const currentItem = dayData[i];
            const previousItem = dayData[i - 1];
            const lux = currentItem.light ?? 0;

            if (lux > 0) {
                luxValues.push(lux);

                // 計算時間間隔（秒）：當前時間 - 前一個時間
                const currentTime = new Date(currentItem.timestamp).getTime();
                const previousTime = new Date(previousItem.timestamp).getTime();
                const timeInterval = (currentTime - previousTime) / 1000;

                // 計算 PPFD (使用 k=54，等同於 k=0.0185)
                const ppfd = lux / 54;

                // 累加 DLI (μmol/s -> mol)
                totalDLI += (ppfd * timeInterval) / 1000000;

                // 累計光照時數
                lightHours += timeInterval / 3600;
            }
        }

        const avgLux = luxValues.length > 0
            ? luxValues.reduce((sum, val) => sum + val, 0) / luxValues.length
            : 0;
        const maxLux = luxValues.length > 0 ? Math.max(...luxValues) : 0;

        return {
            date: dateKey,
            displayDate: dateKey.substring(5), // MM-DD
            dli: parseFloat(totalDLI.toFixed(2)),
            lightHours: parseFloat(lightHours.toFixed(2)),
            avgLux: parseFloat(avgLux.toFixed(1)),
            maxLux: parseFloat(maxLux.toFixed(1)),
            dataPoints: dayData.length,
            rawData: dayData
        };
    }).sort((a, b) => a.date.localeCompare(b.date));

    return dliData;
};

// 時間範圍過濾函數（統一使用台灣時間）
const filterDataByTimeRange = (
    data: SensorData[],
    timeRange: string,
    startDate: string,
    endDate: string
): SensorData[] => {
    let filteredData = [...data];

    // 當前台灣時間
    const now = convertToTaiwanTime(new Date().toISOString());

    if (timeRange === "week") {
        const weekAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
        filteredData = data.filter(item => {
            const itemTaiwanTime = convertToTaiwanTime(item.timestamp);
            return itemTaiwanTime >= weekAgo;
        });
    } else if (timeRange === "month") {
        const monthAgo = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
        filteredData = data.filter(item => {
            const itemTaiwanTime = convertToTaiwanTime(item.timestamp);
            return itemTaiwanTime >= monthAgo;
        });
    } else if (timeRange === "quarter") {
        const quarterAgo = new Date(now.getTime() - 90 * 24 * 60 * 60 * 1000);
        filteredData = data.filter(item => {
            const itemTaiwanTime = convertToTaiwanTime(item.timestamp);
            return itemTaiwanTime >= quarterAgo;
        });
    } else if (timeRange === "custom" && startDate && endDate) {
        // 自訂範圍：startDate 和 endDate 已經是台灣時區的日期字串
        const start = new Date(startDate + 'T00:00:00+08:00');
        const end = new Date(endDate + 'T23:59:59+08:00');

        filteredData = data.filter(item => {
            const itemTaiwanTime = convertToTaiwanTime(item.timestamp);
            return itemTaiwanTime >= start && itemTaiwanTime <= end;
        });
    }

    return filteredData;
};

// 放大圖表組件
const MagnifiedChartCard = ({
                                chartData,
                                chartConfig,
                                isMagnifiedChartShow,
                                setIsMagnifiedChartShow
                            }: {
    chartData: SensorData[];
    chartConfig: {
        dataKey: string;
        [key: string]: { label: string } | string;
    } | null;
    isMagnifiedChartShow: boolean;
    setIsMagnifiedChartShow: (show: boolean) => void;
}) => {
    const [windowSize, setWindowSize] = useState({
        width: typeof window !== 'undefined' ? window.innerWidth : 1000,
        height: typeof window !== 'undefined' ? window.innerHeight : 800,
    });

    useEffect(() => {
        if (typeof window === 'undefined') return;

        const handleResize = () => {
            setWindowSize({
                width: window.innerWidth,
                height: window.innerHeight,
            });
        };

        handleResize();
        window.addEventListener('resize', handleResize);
        return () => window.removeEventListener('resize', handleResize);
    }, []);

    if (!chartConfig || !chartData || chartData.length === 0 || !isMagnifiedChartShow) {
        return null;
    }

    const minWidth = 300;
    const minHeight = 200;

    const isMobile = windowSize.width < 768;
    const isTablet = windowSize.width >= 768 && windowSize.width < 1024;

    let chartWidth, chartHeight, modalPadding, titleSize, closeSize;

    if (isMobile) {
        chartWidth = Math.max(Math.min(windowSize.width - 40, 340), minWidth);
        chartHeight = Math.max(chartWidth * 0.7, minHeight);
        modalPadding = "p-4";
        titleSize = "text-base";
        closeSize = 24;
    } else if (isTablet) {
        chartWidth = Math.max(Math.min(windowSize.width * 0.7, 600), minWidth);
        chartHeight = Math.max(chartWidth * 0.65, minHeight);
        modalPadding = "p-8";
        titleSize = "text-lg";
        closeSize = 32;
    } else {
        chartWidth = Math.max(900, minWidth);
        chartHeight = Math.max(500, minHeight);
        modalPadding = "p-12";
        titleSize = "text-xl";
        closeSize = 40;
    }

    const formatXAxisTick = (timestamp: string) => {
        if (!timestamp) return "";

        try {
            if (timestamp.includes(' ')) {
                return timestamp.split(' ')[1].substring(0, 5);
            }
            const taiwanTime = convertToTaiwanTime(timestamp);
            const hour = String(taiwanTime.getUTCHours()).padStart(2, '0');
            const minute = String(taiwanTime.getUTCMinutes()).padStart(2, '0');
            return `${hour}:${minute}`;
        } catch (error) {
            console.error("時間格式化錯誤:", error);
            return "";
        }
    };

    const getDataLabel = () => {
        switch(chartConfig.dataKey) {
            case 'temperature': return "溫度";
            case 'humidity': return "濕度";
            case 'co2': return "CO2濃度";
            case 'eco2': return "CO2濃度";
            case 'light': return "光度";
            default: return chartConfig.dataKey;
        }
    };

    const getChartColor = () => {
        switch(chartConfig.dataKey) {
            case 'temperature': return "#ef4444";
            case 'humidity': return "#3b82f6";
            case 'co2': return "#16a34a";
            case 'eco2': return "#16a34a";
            case 'light': return "#f59e0b";
            default: return "#ef4444";
        }
    };

    return (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4 overflow-y-auto">
            <div className={`bg-white rounded-lg shadow-lg ${modalPadding} max-w-full max-h-full flex flex-col relative`}>
                <button
                    onClick={() => setIsMagnifiedChartShow(false)}
                    className="absolute right-3 top-3 text-gray-500 hover:text-gray-800"
                    aria-label="關閉"
                >
                    <X size={closeSize} />
                </button>

                <div className={`${titleSize} font-medium text-center mb-6 mt-2`}>
                    {getDataLabel()} - 詳細數據
                </div>

                <div style={{ width: chartWidth, height: chartHeight }} className="mx-auto">
                    <ResponsiveContainer width="100%" height="100%">
                        <LineChart
                            data={chartData}
                            margin={{
                                top: 20,
                                right: 20,
                                left: 20,
                                bottom: isMobile ? 60 : 40
                            }}
                        >
                            <CartesianGrid vertical={false} opacity={0.4} />
                            <XAxis
                                dataKey="adjustedTimestamp"
                                tickLine={false}
                                axisLine={false}
                                tickMargin={20}
                                tickFormatter={formatXAxisTick}
                                angle={isMobile ? -65 : -45}
                                textAnchor="end"
                                height={isMobile ? 80 : 60}
                                tick={{ fontSize: isMobile ? 8 : 10 }}
                                minTickGap={isMobile ? 10 : 40}
                            />
                            <YAxis
                                tickLine={false}
                                axisLine={false}
                                tick={{ fontSize: isMobile ? 10 : 12 }}
                            />
                            <Tooltip />
                            <Line
                                dataKey={chartConfig.dataKey}
                                type="monotone"
                                stroke={getChartColor()}
                                strokeWidth={2}
                                dot={false}
                                activeDot={{ r: 6 }}
                            />
                        </LineChart>
                    </ResponsiveContainer>
                </div>
            </div>
        </div>
    );
};

// 農業分析圖表組件（包含光度和 DLI）
const AgriculturalChart = ({
                               sensorData,
                               dataKey,
                               title,
                               sensorNumber,
                               onTimeRangeChange
                           }: {
    sensorData: SensorData[];
    dataKey: string;
    title: string;
    sensorNumber: number;
    onTimeRangeChange?: (timeRange: string, startDate: string, endDate: string) => void;
}) => {
    const [timeRange, setTimeRange] = useState("week");
    const [startDate, setStartDate] = useState("");
    const [endDate, setEndDate] = useState("");
    const [chartData, setChartData] = useState<AgriculturalData[]>([]);
    const [dliData, setDliData] = useState<DailyDLI[]>([]);
    const [showCustomRange, setShowCustomRange] = useState(false);
    const [timeGranularity, setTimeGranularity] = useState<"hour" | "day">("hour");

    const [dayData, setDayData] = useState<SensorData[]>([]);
    const [showMagnifiedChart, setShowMagnifiedChart] = useState(false);
    const [magnifiedChartConfig, setMagnifiedChartConfig] = useState<{
        dataKey: string;
        [key: string]: { label: string } | string;
    } | null>(null);

    // 新增狀態：控制顯示 Lux 或 DLI (只在 light 時使用)
    const [lightDisplayMode, setLightDisplayMode] = useState<"lux" | "dli">("lux");

    const timeRangeOptions = [
        { value: "week", label: "最近一週" },
        { value: "month", label: "最近一個月" },
        { value: "quarter", label: "最近三個月" },
        { value: "custom", label: "自訂範圍" }
    ];

    const calculateAgriculturalData = useCallback((data: SensorData[], range: string, granularity: "hour" | "day"): AgriculturalData[] => {
        if (!data || data.length === 0) return [];

        const filteredData = filterDataByTimeRange(data, range, startDate, endDate);

        const groupedData: { [key: string]: SensorData[] } = {};

        filteredData.forEach(item => {
            if (!item.timestamp) return;

            const taiwanDateTime = formatTaiwanDateTime(item.timestamp);

            let groupKey: string;
            if (granularity === "hour") {
                groupKey = taiwanDateTime.substring(0, 13); // YYYY-MM-DD HH
            } else {
                groupKey = taiwanDateTime.split(' ')[0]; // YYYY-MM-DD
            }

            if (!groupedData[groupKey]) {
                groupedData[groupKey] = [];
            }

            groupedData[groupKey].push({
                ...item,
                adjustedTimestamp: taiwanDateTime
            });
        });

        const agriculturalData = Object.keys(groupedData)
            .map(key => {
                const values = groupedData[key]
                    .map(item => {
                        if (dataKey === 'co2') {
                            return item.co2 ?? null;
                        } else if (dataKey === 'eco2') {
                            return item.eco2 ?? null;
                        } else {
                            return item[dataKey as keyof SensorData] as number | null;
                        }
                    })
                    .filter((val): val is number => val !== null && val !== undefined && !isNaN(val) && val >= 0);

                if (values.length === 0) return null;

                const min = Math.min(...values);
                const max = Math.max(...values);
                const avg = values.reduce((sum, val) => sum + val, 0) / values.length;

                let displayDate: string;
                if (granularity === "hour") {
                    displayDate = key.substring(5); // MM-DD HH
                } else {
                    displayDate = key.substring(5); // MM-DD
                }

                return {
                    date: key,
                    displayDate: displayDate,
                    min: parseFloat(min.toFixed(1)),
                    max: parseFloat(max.toFixed(1)),
                    avg: parseFloat(avg.toFixed(1)),
                    rawData: groupedData[key]
                };
            })
            .filter((item): item is AgriculturalData => item !== null)
            .sort((a, b) => a.date.localeCompare(b.date));

        return agriculturalData;
    }, [dataKey, startDate, endDate]);

    useEffect(() => {
        const newChartData = calculateAgriculturalData(sensorData, timeRange, timeGranularity);
        setChartData(newChartData);

        // 如果是光度數據，計算 DLI
        if (dataKey === 'light') {
            let newDliData;

            if (timeRange === 'week') {
                // 「最近一週」特殊處理：只顯示今天之前的完整 7 天
                const now = convertToTaiwanTime(new Date().toISOString());
                const today = formatTaiwanDate(new Date().toISOString());

                // 計算 7 天前的日期（不包含今天）
                const sevenDaysAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
                const sevenDaysAgoStr = sevenDaysAgo.toISOString().split('T')[0]; // YYYY-MM-DD

                // 過濾數據：從 7 天前 00:00 到昨天 23:59
                const dliFilteredData = sensorData.filter(item => {
                    const itemDate = formatTaiwanDate(item.timestamp);
                    return itemDate >= sevenDaysAgoStr && itemDate < today; // 不包含今天
                });

                newDliData = calculateDLI(dliFilteredData);

                // 只保留最近的 7 天
                if (newDliData.length > 7) {
                    newDliData = newDliData.slice(-7);
                }
            } else {
                // 其他時間範圍：使用標準過濾
                const filteredData = filterDataByTimeRange(sensorData, timeRange, startDate, endDate);
                newDliData = calculateDLI(filteredData);
            }

            setDliData(newDliData);
        }
    }, [sensorData, timeRange, timeGranularity, dataKey, calculateAgriculturalData, startDate, endDate]);

    // 通知父組件時間範圍變更
    useEffect(() => {
        if (onTimeRangeChange) {
            onTimeRangeChange(timeRange, startDate, endDate);
        }
    }, [timeRange, startDate, endDate, onTimeRangeChange]);

    const handleChartClick = (data: unknown) => {
        console.log('圖表被點擊:', data);

        const clickEventData = data as { activePayload?: Array<{ payload: AgriculturalData | DailyDLI }>; activeLabel?: string };

        if (!clickEventData || (!clickEventData.activePayload && !clickEventData.activeLabel)) return;

        let clickedData;
        if (clickEventData.activePayload && clickEventData.activePayload[0]) {
            clickedData = clickEventData.activePayload[0].payload as (AgriculturalData | DailyDLI);
        } else if (clickEventData.activeLabel) {
            // 根據當前顯示模式決定從哪個數據源查找
            if (dataKey === 'light' && lightDisplayMode === 'dli') {
                clickedData = dliData.find(item => item.displayDate === clickEventData.activeLabel);
            } else {
                clickedData = chartData.find(item => item.displayDate === clickEventData.activeLabel);
            }
        }

        if (!clickedData || !clickedData.rawData) {
            console.log('無法找到點擊數據:', clickedData);
            return;
        }

        console.log('點擊了日期:', clickedData.date, '數據點數量:', clickedData.rawData.length);

        setDayData(clickedData.rawData);

        setMagnifiedChartConfig({
            dataKey: dataKey,
            [dataKey]: { label: getDataLabel() }
        });

        setShowMagnifiedChart(true);
    };

    const CustomTooltip = ({
                               active,
                               payload
                           }: {
        active?: boolean;
        payload?: Array<{ payload: AgriculturalData }>;
    }) => {
        if (active && payload && payload.length > 0) {
            const data = payload[0].payload as AgriculturalData;

            return (
                <div className="bg-white p-3 border rounded-md shadow-lg">
                    <p className="font-medium text-gray-800 mb-2">{data.date}</p>
                    <div className="space-y-1 text-sm">
                        <div className="flex justify-between">
                            <span className="text-gray-600">平均:</span>
                            <span className="font-medium">{data.avg} {getUnit()}</span>
                        </div>
                        <div className="flex justify-between">
                            <span className="text-red-500">最高:</span>
                            <span className="font-medium">{data.max} {getUnit()}</span>
                        </div>
                        <div className="flex justify-between">
                            <span className="text-blue-500">最低:</span>
                            <span className="font-medium">{data.min} {getUnit()}</span>
                        </div>
                    </div>
                    <p className="text-xs text-gray-500 mt-1">點擊查看詳情</p>
                </div>
            );
        }
        return null;
    };

    const CustomDLITooltip = ({
                                  active,
                                  payload
                              }: {
        active?: boolean;
        payload?: Array<{ payload: DailyDLI }>;
    }) => {
        if (active && payload && payload.length > 0) {
            const data = payload[0].payload as DailyDLI;

            return (
                <div className="bg-white p-3 border rounded-md shadow-lg">
                    <p className="font-medium text-gray-800 mb-2">{data.date}</p>
                    <div className="space-y-1 text-sm">
                        <div className="flex justify-between gap-4">
                            <span className="text-amber-600 font-semibold">DLI:</span>
                            <span className="font-bold text-amber-700">{data.dli} mol/m²/day</span>
                        </div>
                        <div className="flex justify-between gap-4">
                            <span className="text-gray-600">光照時數:</span>
                            <span className="font-medium">{data.lightHours} 小時</span>
                        </div>
                        <div className="flex justify-between gap-4">
                            <span className="text-gray-600">平均光度:</span>
                            <span className="font-medium">{data.avgLux} lux</span>
                        </div>
                        <div className="flex justify-between gap-4">
                            <span className="text-gray-600">最大光度:</span>
                            <span className="font-medium">{data.maxLux} lux</span>
                        </div>
                    </div>
                </div>
            );
        }
        return null;
    };

    const getDataLabel = () => {
        switch(dataKey) {
            case 'temperature': return "溫度";
            case 'humidity': return "濕度";
            case 'co2': return "CO2濃度";
            case 'eco2': return "CO2濃度";
            case 'light': return "光度";
            default: return dataKey;
        }
    };

    const getUnit = () => {
        switch(dataKey) {
            case 'temperature': return "°C";
            case 'humidity': return "%";
            case 'co2': return "ppm";
            case 'eco2': return "ppm";
            case 'light': return "lux";
            default: return "";
        }
    };

    const handleTimeRangeChange = (range: string) => {
        setTimeRange(range);
        setShowCustomRange(range === "custom");
    };

    // 光度圖表顯示 DLI
    if (dataKey === 'light') {
        return (
            <>
                <MagnifiedChartCard
                    chartData={dayData}
                    chartConfig={magnifiedChartConfig}
                    isMagnifiedChartShow={showMagnifiedChart}
                    setIsMagnifiedChartShow={setShowMagnifiedChart}
                />

                <div className="bg-white rounded-lg shadow-md p-6 mt-6">
                    <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4 mb-6">
                        <div>
                            <h3 className="text-xl font-semibold text-gray-800">
                                {title || `感測器 ${sensorNumber} 號 - ${getDataLabel()} 與 DLI 分析`}
                            </h3>
                            <p className="text-sm text-gray-600">
                                光度趨勢與每日累積光量（DLI），點擊光度圖表可查看詳細數據 (時區: UTC+8)
                            </p>
                        </div>

                        <div className="flex flex-col gap-2">
                            <div className="relative">
                                <select
                                    value={timeRange}
                                    onChange={(e) => handleTimeRangeChange(e.target.value)}
                                    className="appearance-none bg-white border border-gray-300 rounded-md px-4 py-2 pr-8 focus:outline-none focus:ring-2 focus:ring-blue-500"
                                >
                                    {timeRangeOptions.map(option => (
                                        <option key={option.value} value={option.value}>
                                            {option.label}
                                        </option>
                                    ))}
                                </select>
                                <ChevronDown className="absolute right-2 top-1/2 transform -translate-y-1/2 w-4 h-4 text-gray-500 pointer-events-none" />
                            </div>

                            {showCustomRange && (
                                <div className="flex gap-2 items-center">
                                    <input
                                        type="date"
                                        value={startDate}
                                        onChange={(e) => setStartDate(e.target.value)}
                                        min={EARLIEST_DATE}
                                        className="border border-gray-300 rounded px-2 py-1 text-sm"
                                    />
                                    <span className="text-gray-500">至</span>
                                    <input
                                        type="date"
                                        value={endDate}
                                        onChange={(e) => setEndDate(e.target.value)}
                                        min={startDate || EARLIEST_DATE}
                                        className="border border-gray-300 rounded px-2 py-1 text-sm"
                                    />
                                </div>
                            )}
                        </div>
                    </div>

                    {/* Lux / DLI 切換按鈕 */}
                    <div className="flex justify-center mb-6">
                        <div className="flex gap-2 bg-gray-100 rounded-md p-1">
                            <button
                                onClick={() => setLightDisplayMode("lux")}
                                className={`px-4 py-2 rounded-md text-sm font-medium transition-colors ${
                                    lightDisplayMode === "lux"
                                        ? "bg-white text-amber-600 shadow-sm"
                                        : "text-gray-600 hover:text-gray-800"
                                }`}
                            >
                                光度 (Lux)
                            </button>
                            <button
                                onClick={() => setLightDisplayMode("dli")}
                                className={`px-4 py-2 rounded-md text-sm font-medium transition-colors ${
                                    lightDisplayMode === "dli"
                                        ? "bg-white text-amber-600 shadow-sm"
                                        : "text-gray-600 hover:text-gray-800"
                                }`}
                            >
                                每日累積光量 (DLI)
                            </button>
                        </div>
                    </div>

                    {(lightDisplayMode === "lux" ? chartData : dliData).length === 0 ? (
                        <div className="flex justify-center items-center h-64">
                            <p>選擇的時間範圍內無可用數據</p>
                        </div>
                    ) : (
                        <>
                            {/* 顯示 DLI 柱狀圖 */}
                            {lightDisplayMode === "dli" && (
                                <div>
                                    <h4 className="text-lg font-semibold text-gray-700 mb-4">每日累積光量 (DLI)</h4>
                                    <div className="h-96 w-full">
                                        <ResponsiveContainer width="100%" height="100%">
                                            <BarChart
                                                data={dliData}
                                                margin={{ top: 20, right: 30, left: 20, bottom: 60 }}
                                            >
                                                <CartesianGrid strokeDasharray="3 3" opacity={0.3} />
                                                <XAxis
                                                    dataKey="displayDate"
                                                    angle={-45}
                                                    textAnchor="end"
                                                    height={60}
                                                    tick={{ fontSize: 12 }}
                                                />
                                                <YAxis
                                                    label={{ value: 'DLI (mol/m²/day)', angle: -90, position: 'insideLeft' }}
                                                    tick={{ fontSize: 12 }}
                                                />
                                                <Tooltip content={<CustomDLITooltip />} />
                                                <Bar dataKey="dli" fill="#f59e0b" />
                                            </BarChart>
                                        </ResponsiveContainer>
                                    </div>

                                    {/* DLI 統計資訊 */}
                                    <div className="mt-6">
                                        <div className="p-4 bg-amber-50 rounded-lg">
                                            <h5 className="font-medium mb-2 text-amber-900">DLI 統計資訊</h5>
                                            <div className="grid grid-cols-2 md:grid-cols-4 gap-4 text-sm">
                                                <div>
                                                    <span className="text-gray-600">期間最高:</span>
                                                    <span className="ml-2 font-medium text-amber-700">
                                                        {Math.max(...dliData.map(d => d.dli)).toFixed(2)} mol/m²/day
                                                    </span>
                                                </div>
                                                <div>
                                                    <span className="text-gray-600">期間最低:</span>
                                                    <span className="ml-2 font-medium text-amber-700">
                                                        {Math.min(...dliData.map(d => d.dli)).toFixed(2)} mol/m²/day
                                                    </span>
                                                </div>
                                                <div>
                                                    <span className="text-gray-600">平均 DLI:</span>
                                                    <span className="ml-2 font-medium text-amber-700">
                                                        {(dliData.reduce((sum, d) => sum + d.dli, 0) / dliData.length).toFixed(2)} mol/m²/day
                                                    </span>
                                                </div>
                                                <div>
                                                    <span className="text-gray-600">數據天數:</span>
                                                    <span className="ml-2 font-medium">{dliData.length} 天</span>
                                                </div>
                                            </div>
                                        </div>
                                    </div>
                                </div>
                            )}

                            {/* 顯示光度趨勢圖 */}
                            {lightDisplayMode === "lux" && (
                                <div>
                                    <div className="flex items-center justify-between mb-4">
                                        <h4 className="text-lg font-semibold text-gray-700">光度趨勢分析</h4>
                                        <div className="flex gap-2 bg-gray-100 rounded-md p-1">
                                            <button
                                                onClick={() => setTimeGranularity("hour")}
                                                className={`px-4 py-1 rounded-md text-sm font-medium transition-colors ${
                                                    timeGranularity === "hour"
                                                        ? "bg-white text-blue-600 shadow-sm"
                                                        : "text-gray-600 hover:text-gray-800"
                                                }`}
                                            >
                                                小時
                                            </button>
                                            <button
                                                onClick={() => setTimeGranularity("day")}
                                                className={`px-4 py-1 rounded-md text-sm font-medium transition-colors ${
                                                    timeGranularity === "day"
                                                        ? "bg-white text-blue-600 shadow-sm"
                                                        : "text-gray-600 hover:text-gray-800"
                                                }`}
                                            >
                                                天
                                            </button>
                                        </div>
                                    </div>

                                    <div className="h-96 w-full">
                                        <ResponsiveContainer width="100%" height="100%">
                                            <ComposedChart
                                                data={chartData}
                                                margin={{ top: 20, right: 30, left: 20, bottom: 60 }}
                                                onClick={handleChartClick}
                                                style={{ cursor: 'pointer' }}
                                            >
                                                <CartesianGrid strokeDasharray="3 3" opacity={0.3} />
                                                <XAxis
                                                    dataKey="displayDate"
                                                    angle={-45}
                                                    textAnchor="end"
                                                    height={60}
                                                    tick={{ fontSize: 12 }}
                                                />
                                                <YAxis tick={{ fontSize: 12 }} />
                                                <Tooltip content={<CustomTooltip />} />
                                                <Legend />

                                                <Area
                                                    dataKey="max"
                                                    fill="#fef3c7"
                                                    stroke="none"
                                                    fillOpacity={0.3}
                                                />
                                                <Area
                                                    dataKey="min"
                                                    fill="#ffffff"
                                                    stroke="none"
                                                />

                                                <Line
                                                    type="monotone"
                                                    dataKey="avg"
                                                    stroke="#f59e0b"
                                                    strokeWidth={3}
                                                    name="平均值"
                                                    dot={{ fill: '#f59e0b', r: 4 }}
                                                />

                                                <Line
                                                    type="monotone"
                                                    dataKey="max"
                                                    stroke="#ef4444"
                                                    strokeWidth={2}
                                                    name="最高值"
                                                    dot={{ fill: '#ef4444', r: 3 }}
                                                    strokeDasharray="3 3"
                                                />
                                                <Line
                                                    type="monotone"
                                                    dataKey="min"
                                                    stroke="#06b6d4"
                                                    strokeWidth={2}
                                                    name="最低值"
                                                    dot={{ fill: '#06b6d4', r: 3 }}
                                                    strokeDasharray="3 3"
                                                />
                            </ComposedChart>
                                        </ResponsiveContainer>
                                    </div>

                                    <div className="mt-6">
                                        <div className="p-4 bg-gray-50 rounded-lg">
                                            <h5 className="font-medium mb-2">光度統計資訊</h5>
                                            <div className="grid grid-cols-2 md:grid-cols-4 gap-4 text-sm">
                                                <div>
                                                    <span className="text-gray-600">期間最高:</span>
                                                    <span className="ml-2 font-medium text-red-500">
                                                        {Math.max(...chartData.map(d => d.max)).toFixed(1)} lux
                                                    </span>
                                                </div>
                                                <div>
                                                    <span className="text-gray-600">期間最低:</span>
                                                    <span className="ml-2 font-medium text-blue-500">
                                                        {Math.min(...chartData.map(d => d.min)).toFixed(1)} lux
                                                    </span>
                                                </div>
                                                <div>
                                                    <span className="text-gray-600">平均值:</span>
                                                    <span className="ml-2 font-medium text-green-600">
                                                        {(chartData.reduce((sum, d) => sum + d.avg, 0) / chartData.length).toFixed(1)} lux
                                                    </span>
                                                </div>
                                                <div>
                                                    <span className="text-gray-600">數據{timeGranularity === "hour" ? "小時" : "天"}數:</span>
                                                    <span className="ml-2 font-medium">{chartData.length} {timeGranularity === "hour" ? "小時" : "天"}</span>
                                                </div>
                                            </div>
                                        </div>
                                    </div>
                                </div>
                            )}
                        </>
                    )}
                </div>
            </>
        );
    }

    // 其他數據類型的圖表（溫度、濕度、CO2）保持原樣
    return (
        <>
            <MagnifiedChartCard
                chartData={dayData}
                chartConfig={magnifiedChartConfig}
                isMagnifiedChartShow={showMagnifiedChart}
                setIsMagnifiedChartShow={setShowMagnifiedChart}
            />

            <div className="bg-white rounded-lg shadow-md p-6 mt-6">
                <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4 mb-6">
                    <div>
                        <h3 className="text-xl font-semibold text-gray-800">
                            {title || `感測器 ${sensorNumber} 號 - ${getDataLabel()} 趨勢分析圖`}
                        </h3>
                        <p className="text-sm text-gray-600">
                            顯示每{timeGranularity === "hour" ? "小時" : "日"}最高、最低、平均值趨勢，點擊圖表可查看該{timeGranularity === "hour" ? "小時" : "天"}詳細數據 (時區: UTC+8)
                        </p>
                    </div>

                    <div className="flex flex-col gap-2">
                        <div className="flex gap-2 bg-gray-100 rounded-md p-1">
                            <button
                                onClick={() => setTimeGranularity("hour")}
                                className={`px-4 py-1 rounded-md text-sm font-medium transition-colors ${
                                    timeGranularity === "hour"
                                        ? "bg-white text-blue-600 shadow-sm"
                                        : "text-gray-600 hover:text-gray-800"
                                }`}
                            >
                                小時
                            </button>
                            <button
                                onClick={() => setTimeGranularity("day")}
                                className={`px-4 py-1 rounded-md text-sm font-medium transition-colors ${
                                    timeGranularity === "day"
                                        ? "bg-white text-blue-600 shadow-sm"
                                        : "text-gray-600 hover:text-gray-800"
                                }`}
                            >
                                天
                            </button>
                        </div>

                        <div className="relative">
                            <select
                                value={timeRange}
                                onChange={(e) => handleTimeRangeChange(e.target.value)}
                                className="appearance-none bg-white border border-gray-300 rounded-md px-4 py-2 pr-8 focus:outline-none focus:ring-2 focus:ring-blue-500"
                            >
                                {timeRangeOptions.map(option => (
                                    <option key={option.value} value={option.value}>
                                        {option.label}
                                    </option>
                                ))}
                            </select>
                            <ChevronDown className="absolute right-2 top-1/2 transform -translate-y-1/2 w-4 h-4 text-gray-500 pointer-events-none" />
                        </div>

                        {showCustomRange && (
                            <div className="flex gap-2 items-center">
                                <input
                                    type="date"
                                    value={startDate}
                                    onChange={(e) => setStartDate(e.target.value)}
                                    min={EARLIEST_DATE}
                                    className="border border-gray-300 rounded px-2 py-1 text-sm"
                                />
                                <span className="text-gray-500">至</span>
                                <input
                                    type="date"
                                    value={endDate}
                                    onChange={(e) => setEndDate(e.target.value)}
                                    min={startDate || EARLIEST_DATE}
                                    className="border border-gray-300 rounded px-2 py-1 text-sm"
                                />
                            </div>
                        )}
                    </div>
                </div>

                {chartData.length === 0 ? (
                    <div className="flex justify-center items-center h-64">
                        <p>選擇的時間範圍內無可用數據</p>
                    </div>
                ) : (
                    <div className="h-96 w-full">
                        <ResponsiveContainer width="100%" height="100%">
                            <ComposedChart
                                data={chartData}
                                margin={{ top: 20, right: 30, left: 20, bottom: 60 }}
                                onClick={handleChartClick}
                                style={{ cursor: 'pointer' }}
                            >
                                <CartesianGrid strokeDasharray="3 3" opacity={0.3} />
                                <XAxis
                                    dataKey="displayDate"
                                    angle={-45}
                                    textAnchor="end"
                                    height={60}
                                    tick={{ fontSize: 12 }}
                                />
                                <YAxis tick={{ fontSize: 12 }} />
                                <Tooltip content={<CustomTooltip />} />
                                <Legend />

                                <Area
                                    dataKey="max"
                                    fill="#fef3c7"
                                    stroke="none"
                                    fillOpacity={0.3}
                                />
                                <Area
                                    dataKey="min"
                                    fill="#ffffff"
                                    stroke="none"
                                />

                                <Line
                                    type="monotone"
                                    dataKey="avg"
                                    stroke="#3b82f6"
                                    strokeWidth={3}
                                    name="平均值"
                                    dot={{ fill: '#3b82f6', r: 4 }}
                                />

                                <Line
                                    type="monotone"
                                    dataKey="max"
                                    stroke="#ef4444"
                                    strokeWidth={2}
                                    name="最高值"
                                    dot={{ fill: '#ef4444', r: 3 }}
                                    strokeDasharray="3 3"
                                />
                                <Line
                                    type="monotone"
                                    dataKey="min"
                                    stroke="#06b6d4"
                                    strokeWidth={2}
                                    name="最低值"
                                    dot={{ fill: '#06b6d4', r: 3 }}
                                    strokeDasharray="3 3"
                                />
                            </ComposedChart>
                        </ResponsiveContainer>
                    </div>
                )}

                {chartData.length > 0 && (
                    <div className="mt-6">
                        <div className="p-4 bg-gray-50 rounded-lg">
                            <h4 className="font-medium mb-2">統計資訊</h4>
                            <div className="grid grid-cols-2 md:grid-cols-4 gap-4 text-sm">
                                <div>
                                    <span className="text-gray-600">期間最高:</span>
                                    <span className="ml-2 font-medium text-red-500">
                                        {Math.max(...chartData.map(d => d.max)).toFixed(1)} {getUnit()}
                                    </span>
                                </div>
                                <div>
                                    <span className="text-gray-600">期間最低:</span>
                                    <span className="ml-2 font-medium text-blue-500">
                                        {Math.min(...chartData.map(d => d.min)).toFixed(1)} {getUnit()}
                                    </span>
                                </div>
                                <div>
                                    <span className="text-gray-600">平均值:</span>
                                    <span className="ml-2 font-medium text-green-600">
                                        {(chartData.reduce((sum, d) => sum + d.avg, 0) / chartData.length).toFixed(1)} {getUnit()}
                                    </span>
                                </div>
                                <div>
                                    <span className="text-gray-600">數據{timeGranularity === "hour" ? "小時" : "天"}數:</span>
                                    <span className="ml-2 font-medium">{chartData.length} {timeGranularity === "hour" ? "小時" : "天"}</span>
                                </div>
                            </div>
                        </div>
                    </div>
                )}
            </div>
        </>
    );
};

// 主應用組件
export default function SensorDashboard() {
    const [allSensorData, setAllSensorData] = useState<{ [key: number]: SensorData[] }>({});
    // 🔥 預設感測器改回 9 (實驗上)
    const [activeSensor, setActiveSensor] = useState<number>(9);
    // 🔥 實驗上預設改回 9
    const [experimentTopSensor, setExperimentTopSensor] = useState<number>(9);
    // 🔥 實驗內預設改回 6
    const [experimentInnerSensor, setExperimentInnerSensor] = useState<number>(6);
    const [activeTab, setActiveTab] = useState("temperature");
    const [isLoading, setIsLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);
    const [mounted, setMounted] = useState(false);

    // 追蹤當前的時間範圍設定（用於 Excel 下載）
    const [currentTimeRange, setCurrentTimeRange] = useState("week");
    const [currentStartDate, setCurrentStartDate] = useState("");
    const [currentEndDate, setCurrentEndDate] = useState("");

    useEffect(() => {
        setMounted(true);
    }, []);

    // 處理時間範圍變更（用於同步 Excel 下載）
    const handleTimeRangeChange = useCallback((timeRange: string, startDate: string, endDate: string) => {
        setCurrentTimeRange(timeRange);
        setCurrentStartDate(startDate);
        setCurrentEndDate(endDate);
    }, []);

    // 下載 Excel 功能（使用與網頁相同的時間範圍，時間顯示為 UTC+8）
    const downloadExcel = async () => {
        const currentSensorData = allSensorData[activeSensor];
        if (!currentSensorData || currentSensorData.length === 0) {
            alert('沒有數據可下載');
            return;
        }

        try {
            const XLSX = await import('xlsx');
            const config = SENSOR_CONFIGS[activeSensor as keyof typeof SENSOR_CONFIGS];

            // 根據當前時間範圍過濾數據（與網頁顯示一致）
            const filteredData = filterDataByTimeRange(
                currentSensorData,
                currentTimeRange,
                currentStartDate,
                currentEndDate
            );

            // Sheet 1: 原始數據（使用過濾後的數據，時間顯示為 UTC+8）
            const excelData = filteredData
                .filter(item => {
                    const temp = item.temperature;
                    const hum = item.humidity;
                    const light = item.light;
                    const co2Val = config.usesCO2 ? item.co2 : item.eco2;

                    return (temp !== null && temp >= 0) ||
                        (hum !== null && hum >= 0) ||
                        (light !== null && light >= 0) ||
                        (co2Val !== null && co2Val !== undefined && co2Val >= 0);
                })
                .map((item, index) => {
                    const baseData = {
                        '序號': index + 1,
                        '時間 (UTC+8)': formatTaiwanDisplayTime(item.timestamp),
                        '溫度 (°C)': (item.temperature !== null && item.temperature >= 0) ? item.temperature : '--',
                        '濕度 (%)': (item.humidity !== null && item.humidity >= 0) ? item.humidity : '--',
                    };

                    if (config.usesCO2) {
                        return {
                            ...baseData,
                            'CO2濃度 (ppm)': (item.co2 !== null && item.co2 !== undefined && item.co2 >= 0) ? item.co2 : '--',
                            '光度 (lux)': (item.light !== null && item.light >= 0) ? item.light : '--'
                        };
                    } else {
                        return {
                            ...baseData,
                            'CO2濃度 (ppm)': (item.eco2 !== null && item.eco2 !== undefined && item.eco2 >= 0) ? item.eco2 : '--',
                            '光度 (lux)': (item.light !== null && item.light >= 0) ? item.light : '--'
                        };
                    }
                });

            // Sheet 2: DLI 每日彙總（使用過濾後的數據）
            const dliData = calculateDLI(filteredData);
            const dliExcelData = dliData.map((item, index) => ({
                '序號': index + 1,
                '日期 (UTC+8)': item.date,
                'DLI (mol/m²/day)': item.dli,
                '光照時數 (小時)': item.lightHours,
                '平均光度 (lux)': item.avgLux,
                '最大光度 (lux)': item.maxLux
            }));

            // 創建工作簿
            const wb = XLSX.utils.book_new();

            // 添加原始數據工作表
            const ws1 = XLSX.utils.json_to_sheet(excelData);
            const colWidths1 = [
                { wch: 8 },
                { wch: 20 },
                { wch: 12 },
                { wch: 12 },
                { wch: 15 },
                { wch: 12 }
            ];
            ws1['!cols'] = colWidths1;
            XLSX.utils.book_append_sheet(wb, ws1, '原始數據');

            // 添加 DLI 工作表
            const ws2 = XLSX.utils.json_to_sheet(dliExcelData);
            const colWidths2 = [
                { wch: 8 },
                { wch: 16 },
                { wch: 18 },
                { wch: 16 },
                { wch: 16 },
                { wch: 16 }
            ];
            ws2['!cols'] = colWidths2;
            XLSX.utils.book_append_sheet(wb, ws2, 'DLI每日彙總');

            const now = new Date();
            const fileName = `${config.name}數據含DLI_${now.getFullYear()}${(now.getMonth() + 1).toString().padStart(2, '0')}${now.getDate().toString().padStart(2, '0')}_${now.getHours().toString().padStart(2, '0')}${now.getMinutes().toString().padStart(2, '0')}.xlsx`;

            XLSX.writeFile(wb, fileName);

            console.log(`已下載 ${excelData.length} 筆原始數據和 ${dliExcelData.length} 天 DLI 數據到 ${fileName}`);
        } catch (error) {
            console.error('下載Excel時發生錯誤:', error);
            alert('下載失敗,請稍後再試');
        }
    };

    const getChartConfigs = (sensorNum: number): ChartConfig[] => {
        const config = SENSOR_CONFIGS[sensorNum as keyof typeof SENSOR_CONFIGS];

        const baseConfigs = [
            { dataKey: "temperature", label: "溫度", color: "#ef4444" },
            { dataKey: "humidity", label: "濕度", color: "#3b82f6" },
        ];

        const co2Config = config.usesCO2
            ? { dataKey: "co2", label: "CO2濃度", color: "#16a34a" }
            : { dataKey: "eco2", label: "CO2濃度", color: "#16a34a" };

        return [
            ...baseConfigs,
            co2Config,
            { dataKey: "light", label: "光度與DLI", color: "#f59e0b" }
        ];
    };

    const chartConfigs = getChartConfigs(activeSensor);

    useEffect(() => {
        const fetchAllSensorData = async () => {
            try {
                setIsLoading(true);
                setError(null);

                // 🔥 感測器列表改回原本的 [10, 9, 6, 11, 8]
                const sensorNumbers = [10, 9, 6, 11, 8];
                const promises = sensorNumbers.map(async (sensorNum) => {
                    const config = SENSOR_CONFIGS[sensorNum as keyof typeof SENSOR_CONFIGS];
                    const apiUrl = `/api/sensor-data/${config.id}`;

                    console.log(`正在請求感測器 ${sensorNum} 號 (${config.name}) 數據，URL: ${apiUrl}`);

                    const response = await fetch(apiUrl);

                    if (!response.ok) {
                        const errorText = await response.text();
                        console.error(`感測器 ${sensorNum} 號 (${config.id}) 載入失敗:`);
                        console.error(`狀態碼: ${response.status}`);
                        console.error(`錯誤訊息: ${errorText}`);
                        console.error(`完整URL: ${window.location.origin}${apiUrl}`);
                        return { sensorNum, data: [], error: `${response.status}: ${errorText}` };
                    }

                    const data: SensorData[] = await response.json();

                    // 處理數據：將 UTC 時間轉換為 UTC+8 顯示
                    const processedData: SensorData[] = data.map((item) => ({
                        ...item,
                        displayTimestamp: formatTaiwanDisplayTime(item.timestamp)
                    }));

                    console.log(`感測器 ${sensorNum} 號樣本數據 (UTC):`, data[0]?.timestamp);
                    console.log(`感測器 ${sensorNum} 號樣本數據 (UTC+8):`, processedData[0]?.displayTimestamp);

                    return { sensorNum, data: processedData, error: null };
                });

                const results = await Promise.all(promises);

                const newAllSensorData: { [key: number]: SensorData[] } = {};
                results.forEach(({ sensorNum, data, error }) => {
                    newAllSensorData[sensorNum] = data;
                    if (error) {
                        console.log(`感測器 ${sensorNum} 號載入錯誤: ${error}`);
                    } else {
                        console.log(`載入了感測器 ${sensorNum} 號: ${data.length} 筆數據`);
                    }
                });

                setAllSensorData(newAllSensorData);
            } catch (err) {
                console.error('Failed to fetch sensor data:', err);
                setError('無法載入感測器數據，請檢查網路連接或稍後再試。');
            } finally {
                setIsLoading(false);
            }
        };

        fetchAllSensorData();
    }, []);

    const getLatestData = (sensorNum: number): SensorData | null => {
        const sensorData = allSensorData[sensorNum];
        if (!sensorData || sensorData.length === 0) return null;
        return sensorData[sensorData.length - 1];
    };

    const currentSensorData = allSensorData[activeSensor] || [];
    const latestData = getLatestData(activeSensor);

    if (!mounted) {
        return null;
    }

    if (error) {
        return (
            <div className="min-h-screen bg-gray-50 flex items-center justify-center">
                <div className="text-center">
                    <h1 className="text-2xl font-bold text-red-600 mb-2">載入錯誤</h1>
                    <p className="text-gray-600 mb-4">{error}</p>
                    <button
                        onClick={() => window.location.reload()}
                        className="px-4 py-2 bg-blue-500 text-white rounded-md hover:bg-blue-600"
                    >
                        重新載入
                    </button>
                </div>
            </div>
        );
    }

    return (
        <div className="min-h-screen bg-gray-50">
            <div className="container mx-auto p-4">
                <div className="text-center mb-8">
                    <h1 className="text-3xl font-bold text-gray-800 mb-2">農業場域感測器監控系統</h1>
                    <p className="text-gray-600 mb-1">實驗組與對照組環境感測數據監控</p>
                    <p className="text-sm text-gray-500">時區: UTC+8（台灣標準時間）</p>

                    {/* 功能區塊連結區域 */}
                    <div className="flex justify-center mb-6 mt-4">
                        <div className="bg-white rounded-lg shadow-sm p-1 flex gap-2">
                            <button
                                className="px-4 py-2 rounded-md font-medium bg-blue-500 text-white"
                            >
                                <LayoutDashboard size={20} className="inline mr-2" />
                                儀表板
                            </button>
                            <Link href="/detector">
                                <button
                                    className="px-4 py-2 rounded-md font-medium text-gray-600 hover:bg-gray-100 transition-colors"
                                >
                                    <BrainCircuit size={20} className="inline mr-2" />
                                    產量預測檢測器
                                </button>
                            </Link>
                        </div>
                    </div>

                    <div className="flex justify-center mb-6 mt-4">
                        <div className="bg-white rounded-lg shadow-sm p-1 flex flex-wrap gap-1">
                            <div className="flex gap-1">
                                <button
                                    onClick={() => setActiveSensor(experimentTopSensor)}
                                    className={`px-4 py-2 rounded-md font-medium transition-colors ${
                                        EXPERIMENT_TOP_SENSORS.includes(activeSensor)
                                            ? 'bg-green-500 text-white'
                                            : 'text-gray-600 hover:bg-gray-100'
                                    }`}
                                >
                                    實驗上
                                </button>

                                <button
                                    onClick={() => setActiveSensor(experimentInnerSensor)}
                                    className={`px-4 py-2 rounded-md font-medium transition-colors ${
                                        EXPERIMENT_INNER_SENSORS.includes(activeSensor)
                                            ? 'bg-green-500 text-white'
                                            : 'text-gray-600 hover:bg-gray-100'
                                    }`}
                                >
                                    實驗內
                                </button>
                            </div>

                            <div className="w-px bg-gray-300 mx-2"></div>

                            <div className="flex gap-1">
                                {[10, 8].map((sensorKey) => {
                                    const config = SENSOR_CONFIGS[sensorKey as keyof typeof SENSOR_CONFIGS];
                                    return (
                                        <button
                                            key={sensorKey}
                                            onClick={() => setActiveSensor(sensorKey)}
                                            className={`px-4 py-2 rounded-md font-medium transition-colors ${
                                                activeSensor === sensorKey
                                                    ? 'bg-blue-500 text-white'
                                                    : 'text-gray-600 hover:bg-gray-100'
                                            }`}
                                        >
                                            {config.name}
                                        </button>
                                    );
                                })}
                            </div>
                        </div>
                    </div>

                    {EXPERIMENT_TOP_SENSORS.includes(activeSensor) && (
                        <div className="flex justify-center mb-4">
                            <div className="bg-green-50 rounded-lg p-2 flex gap-2 items-center">
                                <span className="text-sm text-gray-700 font-medium">選擇感測器:</span>
                                {EXPERIMENT_TOP_SENSORS.map((sensorKey) => {
                                    const config = SENSOR_CONFIGS[sensorKey as keyof typeof SENSOR_CONFIGS];
                                    return (
                                        <button
                                            key={sensorKey}
                                            onClick={() => {
                                                setActiveSensor(sensorKey);
                                                setExperimentTopSensor(sensorKey);
                                            }}
                                            className={`px-3 py-1 rounded-md text-sm font-medium transition-colors ${
                                                activeSensor === sensorKey
                                                    ? 'bg-green-600 text-white'
                                                    : 'bg-white text-gray-700 hover:bg-green-100'
                                            }`}
                                        >
                                            {config.name}
                                        </button>
                                    );
                                })}
                            </div>
                        </div>
                    )}

                    {EXPERIMENT_INNER_SENSORS.includes(activeSensor) && (
                        <div className="flex justify-center mb-4">
                            <div className="bg-green-50 rounded-lg p-2 flex gap-2 items-center">
                                <span className="text-sm text-gray-700 font-medium">選擇感測器:</span>
                                {EXPERIMENT_INNER_SENSORS.map((sensorKey) => {
                                    const config = SENSOR_CONFIGS[sensorKey as keyof typeof SENSOR_CONFIGS];
                                    return (
                                        <button
                                            key={sensorKey}
                                            onClick={() => {
                                                setActiveSensor(sensorKey);
                                                setExperimentInnerSensor(sensorKey);
                                            }}
                                            className={`px-3 py-1 rounded-md text-sm font-medium transition-colors ${
                                                activeSensor === sensorKey
                                                    ? 'bg-green-600 text-white'
                                                    : 'bg-white text-gray-700 hover:bg-green-100'
                                            }`}
                                        >
                                            {config.name}
                                        </button>
                                    );
                                })}
                            </div>
                        </div>
                    )}

                    {!isLoading && currentSensorData.length > 0 && (
                        <button
                            onClick={downloadExcel}
                            className="inline-flex items-center px-4 py-2 bg-green-600 text-white rounded-md hover:bg-green-700 transition-colors duration-200"
                        >
                            <Download size={18} className="mr-2" />
                            下載 {SENSOR_CONFIGS[activeSensor as keyof typeof SENSOR_CONFIGS].name} 數據含DLI (Excel)
                        </button>
                    )}
                </div>

                {isLoading ? (
                    <div className="flex justify-center items-center h-64">
                        <div className="text-center">
                            <div className="mb-4 flex space-x-2 justify-center">
                                <div className="w-3 h-3 bg-blue-500 rounded-full animate-bounce" style={{ animationDelay: '0ms' }}></div>
                                <div className="w-3 h-3 bg-blue-500 rounded-full animate-bounce" style={{ animationDelay: '150ms' }}></div>
                                <div className="w-3 h-3 bg-blue-500 rounded-full animate-bounce" style={{ animationDelay: '300ms' }}></div>
                            </div>
                            <p className="text-xl text-gray-600">載入感測器數據中...</p>
                        </div>
                    </div>
                ) : (
                    <>
                        {latestData && (
                            <div className="bg-white rounded-lg shadow-md p-6 mb-8">
                                <div className="text-center mb-4">
                                    <h2 className="text-xl font-semibold text-gray-800">
                                        {SENSOR_CONFIGS[activeSensor as keyof typeof SENSOR_CONFIGS].name} - 最新即時數據
                                    </h2>
                                    <p className="text-sm text-gray-500">
                                        Collection: {SENSOR_CONFIGS[activeSensor as keyof typeof SENSOR_CONFIGS].id}
                                    </p>
                                    <p className="text-sm text-gray-500">
                                        {latestData.displayTimestamp} (UTC+8)
                                    </p>
                                </div>

                                <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                                    {chartConfigs.map((config) => {
                                        let value;
                                        if (config.dataKey === 'co2') {
                                            value = latestData.co2;
                                        } else if (config.dataKey === 'eco2') {
                                            value = latestData.eco2;
                                        } else if (config.dataKey === 'light') {
                                            value = latestData.light;
                                        } else {
                                            value = latestData[config.dataKey as keyof SensorData];
                                        }

                                        const displayValue = (value !== null && value !== undefined && typeof value === 'number' && value >= 0) ? value : '--';

                                        return (
                                            <div key={config.dataKey} className="text-center p-4 bg-gray-50 rounded-lg">
                                                <p className="text-sm text-gray-600 mb-2">
                                                    {config.dataKey === 'light' ? '光度' : config.label}
                                                </p>
                                                <p
                                                    className="text-2xl font-bold"
                                                    style={{ color: displayValue === '--' ? '#9ca3af' : config.color }}
                                                >
                                                    {displayValue}
                                                    {displayValue !== '--' && (
                                                        <span className="text-sm ml-1">
                                                            {config.dataKey === 'temperature' ? '°C' :
                                                                config.dataKey === 'light' ? 'lux' :
                                                                    config.dataKey === 'co2' || config.dataKey === 'eco2' ? 'ppm' : '%'}
                                                        </span>
                                                    )}
                                                </p>
                                            </div>
                                        );
                                    })}
                                </div>

                                <div className="mt-4 text-center">
                                    <p className="text-sm text-gray-600">
                                        共有 {currentSensorData.length} 筆數據記錄
                                    </p>
                                </div>
                            </div>
                        )}

                        {!latestData && (
                            <div className="bg-yellow-50 border-l-4 border-yellow-400 p-4 mb-8">
                                <div className="flex">
                                    <div className="ml-3">
                                        <p className="text-sm text-yellow-700">
                                            {SENSOR_CONFIGS[activeSensor as keyof typeof SENSOR_CONFIGS].name} 目前沒有可用的數據
                                        </p>
                                    </div>
                                </div>
                            </div>
                        )}

                        <div className="flex justify-center mb-6">
                            <div className="bg-white rounded-lg shadow-sm p-1">
                                {chartConfigs.map((config) => (
                                    <button
                                        key={config.dataKey}
                                        onClick={() => setActiveTab(config.dataKey)}
                                        className={`px-4 py-2 rounded-md font-medium transition-colors ${
                                            activeTab === config.dataKey
                                                ? 'bg-blue-500 text-white'
                                                : 'text-gray-600 hover:bg-gray-100'
                                        }`}
                                    >
                                        {config.label}
                                    </button>
                                ))}
                            </div>
                        </div>

                        {currentSensorData.length > 0 ? (
                            chartConfigs.map((config) => (
                                <div
                                    key={config.dataKey}
                                    className={activeTab === config.dataKey ? 'block' : 'hidden'}
                                >
                                    <AgriculturalChart
                                        sensorData={currentSensorData}
                                        dataKey={config.dataKey}
                                        title={`${SENSOR_CONFIGS[activeSensor as keyof typeof SENSOR_CONFIGS].name} - ${config.label} 趨勢分析圖`}
                                        sensorNumber={activeSensor}
                                        onTimeRangeChange={handleTimeRangeChange}
                                    />
                                </div>
                            ))
                        ) : (
                            <div className="bg-white rounded-lg shadow-md p-6">
                                <div className="text-center py-8">
                                    <p className="text-gray-500">
                                        {SENSOR_CONFIGS[activeSensor as keyof typeof SENSOR_CONFIGS].name} 目前沒有數據可顯示
                                    </p>
                                </div>
                            </div>
                        )}
                    </>
                )}
            </div>
        </div>
    );
}