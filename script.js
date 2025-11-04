document.addEventListener('DOMContentLoaded', () => {
    feather.replace();

    // App state
    let parsedData = [], headers = [], chartInstance = null;

    // DOM Elements
    const fileInput = document.getElementById('file-input');
    const fileInfoContainer = document.getElementById('file-info');
    const fileNameElement = document.getElementById('file-name');
    const fileSizeElement = document.getElementById('file-size');
    const chartControls = document.getElementById('chart-controls');
    const previewContainer = document.getElementById('preview-container');
    const emptyState = document.getElementById('empty-state');
    const chartCanvas = document.getElementById('chart');
    const tableHeaders = document.getElementById('table-headers');
    const tableBody = document.getElementById('table-body');
    const chartTypeSelect = document.getElementById('chart-type');
    const xAxisSelect = document.getElementById('x-axis');
    const yAxisSelect = document.getElementById('y-axis');
    const exportBtn = document.getElementById('export-btn');
    const fullscreenBtn = document.getElementById('fullscreen-btn');
    const loadSampleBtn = document.getElementById('load-sample-btn');
    const updateChartBtn = document.getElementById('update-chart-btn');

    // Event Listeners
    fileInput.addEventListener('change', handleFileUpload);
    loadSampleBtn.addEventListener('click', loadSampleData);
    chartTypeSelect.addEventListener('change', updateAxisControlLabels);
    updateChartBtn.addEventListener('click', () => renderChart(false)); // Pass false to indicate it's not a history navigation
    exportBtn.addEventListener('click', exportChart);
    fullscreenBtn.addEventListener('click', toggleFullscreen);

    // --- NEW: HISTORY API LISTENER ---
    window.addEventListener('popstate', (event) => {
        if (event.state && event.state.isInsightState) {
            // Restore the UI from the saved state
            chartTypeSelect.value = event.state.chartType;
            xAxisSelect.value = event.state.categoryCol;
            yAxisSelect.value = event.state.valueCol;
            updateAxisControlLabels();
            
            // Re-render the chart, passing 'true' to prevent pushing a new history state
            renderChart(true);
        }
    });

    async function loadSampleData() {
        showNotification('Loading sample data...', 'success');
        try {
            const response = await fetch('https://jsonplaceholder.typicode.com/users');
            if (!response.ok) throw new Error(`HTTP error! Status: ${response.status}`);
            const data = await response.json();
            
            parsedData = data.map(user => ({
                id: user.id,
                name: user.name,
                username: user.username,
                city: user.address.city,
                company: user.company.name
            }));

            if (parsedData.length === 0) throw new Error('No sample data found.');
            
            headers = Object.keys(parsedData[0]);
            populateUI();
            showNotification('Sample data loaded! Select axes and update chart.', 'success');
        } catch (error) {
            showNotification(`Failed to load sample data: ${error.message}`);
        }
    }

    function handleFileUpload(event) {
        const file = event.target.files[0];
        if (!file) return;

        fileNameElement.textContent = file.name;
        fileSizeElement.textContent = `(${(file.size / 1024).toFixed(2)} KB)`;
        fileInfoContainer.classList.remove('hidden');

        const reader = new FileReader();
        reader.onload = e => {
            try {
                const content = e.target.result;
                if (file.name.endsWith('.csv')) {
                    parsedData = parseCSV(content);
                } else if (file.name.endsWith('.json')) {
                    parsedData = JSON.parse(content);
                    if (!Array.isArray(parsedData) || typeof parsedData[0] !== 'object') throw new Error('JSON must be an array of objects.');
                }
                if (parsedData.length === 0) throw new Error('No data found in file.');
                
                headers = Object.keys(parsedData[0]);
                populateUI();
            } catch (error) {
                showNotification(error.message);
                resetUI();
            }
        };
        reader.onerror = () => {
            showNotification('Error reading file.');
            resetUI();
        };
        reader.readAsText(file);
    }
    
    function parseCSV(content) {
        const lines = content.trim().split('\n');
        const result = [];
        const csvHeaders = lines[0].split(',').map(h => h.trim());
        for (let i = 1; i < lines.length; i++) {
            if (!lines[i].trim()) continue;
            const obj = {};
            const currentLine = lines[i].split(',');
            for (let j = 0; j < csvHeaders.length; j++) {
                let value = currentLine[j] ? currentLine[j].trim() : '';
                if (!isNaN(value) && value.trim() !== '') {
                    value = Number(value);
                }
                obj[csvHeaders[j]] = value;
            }
            result.push(obj);
        }
        return result;
    }

    function populateUI() {
        populateTable();
        populateAxisControls();
        updateAxisControlLabels();
        chartControls.classList.remove('hidden');
        previewContainer.classList.remove('hidden');
        emptyState.classList.add('hidden');
        chartCanvas.classList.remove('hidden');
    }

    function populateTable() {
        tableHeaders.innerHTML = '';
        tableBody.innerHTML = '';
        headers.forEach(header => {
            const th = document.createElement('th');
            th.textContent = header;
            tableHeaders.appendChild(th);
        });
        const displayData = parsedData.slice(0, 100);
        displayData.forEach(row => {
            const tr = document.createElement('tr');
            headers.forEach(header => {
                const td = document.createElement('td');
                td.textContent = row[header];
                tr.appendChild(td);
            });
            tableBody.appendChild(tr);
        });
    }

    function populateAxisControls() {
        const placeholder = '<option value="" disabled selected>-- Select --</option>';
        const optionsHTML = headers.map(header => `<option value="${header}">${header}</option>`).join('');
        xAxisSelect.innerHTML = placeholder + optionsHTML;
        yAxisSelect.innerHTML = placeholder + optionsHTML;
    }

    function updateAxisControlLabels() {
        const chartType = chartTypeSelect.value;
        const xAxisLabel = document.getElementById('x-axis-label');
        const yAxisLabel = document.getElementById('y-axis-label');
        if (chartType === 'pie' || chartType === 'doughnut') {
            xAxisLabel.textContent = 'Categories (Slices)';
            yAxisLabel.textContent = 'Values (Slice Size)';
        } else if (chartType === 'scatter') {
            xAxisLabel.textContent = 'X-Axis (Numeric)';
            yAxisLabel.textContent = 'Y-Axis (Numeric)';
        } else {
            xAxisLabel.textContent = 'X-Axis (Labels)';
            yAxisLabel.textContent = 'Y-Axis (Values)';
        }
    }
    
    function isColumnNumeric(columnName) {
        if (!columnName || parsedData.length === 0) return false;
        return typeof parsedData[0][columnName] === 'number';
    }

    // --- MODIFIED: RENDERCHART NOW ACCEPTS A FLAG ---
    function renderChart(isHistoryNavigation = false) {
        if (parsedData.length === 0) return showNotification('No data loaded to render a chart.');
        
        const chartType = chartTypeSelect.value;
        const categoryCol = xAxisSelect.value;
        const valueCol = yAxisSelect.value;
        
        if (!categoryCol || !valueCol) {
            showNotification('Please select columns for both axes.');
            return;
        }

        if (!isColumnNumeric(valueCol)) {
            showNotification(`The selected 'Value' column ('${valueCol}') must contain numeric data.`, 'error');
            return;
        }

        if (chartInstance) chartInstance.destroy();
        const ctx = chartCanvas.getContext('2d');
        let chartConfig = getBaseChartConfig(chartType);

        if (chartType === 'scatter') {
            if (!isColumnNumeric(categoryCol)) {
                 showNotification(`The selected 'X-Axis' column ('${categoryCol}') must be numeric for a Scatter Plot.`, 'error');
                 return;
            }
            chartConfig.data = {
                datasets: [{
                    label: `${categoryCol} vs ${valueCol}`,
                    data: parsedData.map(row => ({ x: Number(row[categoryCol]) || 0, y: Number(row[valueCol]) || 0})),
                    backgroundColor: 'rgba(139, 92, 246, 0.7)'
                }]
            };
        } else {
            const { labels, values } = aggregateData(parsedData, categoryCol, valueCol);
            chartConfig.data = {
                labels: labels,
                datasets: [{
                    label: valueCol,
                    data: values,
                    backgroundColor: (chartType.includes('pie') || chartType.includes('doughnut') || chartType === 'bar') ? generateColors(values.length) : 'rgba(139, 92, 246, 0.5)',
                    borderColor: (chartType.includes('pie') || chartType.includes('doughnut')) ? '#1f2937' : 'rgba(139, 92, 246, 1)',
                    borderWidth: (chartType.includes('pie') || chartType.includes('doughnut')) ? 2 : 1
                }]
            };
        }

        chartInstance = new Chart(ctx, chartConfig);

        // --- NEW: PUSH STATE TO HISTORY (ONLY IF IT'S NOT A 'POP' ACTION) ---
        if (!isHistoryNavigation) {
            const state = {
                isInsightState: true,
                chartType: chartType,
                categoryCol: categoryCol,
                valueCol: valueCol
            };
            const url = `#${chartType}/${categoryCol}-vs-${valueCol}`;
            history.pushState(state, '', url);
        }
    }

    function getBaseChartConfig(chartType) {
        const isPieChart = chartType.includes('pie') || chartType.includes('doughnut');
        const config = {
            type: chartType,
            options: {
                responsive: true,
                maintainAspectRatio: false,
                plugins: {
                    legend: { labels: { color: '#f9fafb' } },
                    tooltip: { callbacks: { label: (ctx) => `${ctx.dataset.label || ctx.label}: ${typeof ctx.raw === 'object' ? `(${ctx.raw.x}, ${ctx.raw.y})` : ctx.raw}` } },
                    zoom: {
                        pan: { enabled: !isPieChart, mode: 'xy' },
                        zoom: { wheel: { enabled: !isPieChart }, pinch: { enabled: !isPieChart }, mode: 'xy' }
                    }
                }
            }
        };
        if (!isPieChart) {
            config.options.scales = {
                y: { beginAtZero: true, grid: { color: 'rgba(75, 85, 99, 0.5)' }, ticks: { color: '#9ca3af' } },
                x: { grid: { display: false }, ticks: { color: '#9ca3af' } }
            };
        }
        return config;
    }

    function aggregateData(data, categoryKey, valueKey) {
        const accumulator = new Map();
        data.forEach(item => {
            const category = item[categoryKey];
            const value = Number(item[valueKey]) || 0;
            if (accumulator.has(category)) {
                accumulator.set(category, accumulator.get(category) + value);
            } else {
                accumulator.set(category, value);
            }
        });
        return { labels: [...accumulator.keys()], values: [...accumulator.values()] };
    }

    function generateColors(count) {
        const colors = [];
        for (let i = 0; i < count; i++) {
            const hue = (i * 222.5) % 360; // Golden angle for better color distribution
            colors.push(`hsla(${hue}, 70%, 60%, 0.8)`);
        }
        return colors;
    }

    function exportChart() {
        if (!chartInstance) return showNotification('No chart to export.');
        const link = document.createElement('a');
        link.download = 'insight-chart.png';
        link.href = chartCanvas.toDataURL('image/png', 1.0);
        link.click();
    }
    
    function toggleFullscreen() {
        const elem = document.getElementById('chart-wrapper');
        if (!document.fullscreenElement) {
            if (elem.requestFullscreen) elem.requestFullscreen().catch(err => showNotification(`Error enabling full-screen: ${err.message}`));
        } else {
            if (document.exitFullscreen) document.exitFullscreen();
        }
    }

    function resetUI() {
        fileInput.value = '';
        fileInfoContainer.classList.add('hidden');
        chartControls.classList.add('hidden');
        previewContainer.classList.add('hidden');
        emptyState.classList.remove('hidden');
        chartCanvas.classList.add('hidden');
        if (chartInstance) chartInstance.destroy();
        parsedData = [];
        headers = [];
        history.replaceState(null, '', ' '); // Clear the URL hash
    }
    
    function showNotification(message, type = 'error') {
        const container = document.getElementById('notification-container');
        const notif = document.createElement('div');
        notif.className = `notification ${type}`;
        notif.textContent = message;
        container.appendChild(notif);
        setTimeout(() => {
            notif.style.transition = 'opacity 0.3s ease';
            notif.style.opacity = '0';
            setTimeout(() => notif.remove(), 300);
        }, 3000);
    }
});