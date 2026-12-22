self.onmessage = ({data}) => {
    const statistics = data.map(([attribute, values]) => {
        values.sort((first, second) => first - second);
        const middle = Math.floor(values.length / 2);
        const median = values.length % 2
            ? values[middle]
            : (values[middle - 1] + values[middle]) / 2;
        const mean = values.reduce((sum, value) => sum + value, 0) / values.length;
        return [attribute, values[0], median, values[values.length - 1], mean];
    });
    self.postMessage(statistics);
};
