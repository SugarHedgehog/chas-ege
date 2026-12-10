'use strict';
const fixture=require('../helpers/canvasOperations');
module.exports=function(QUnit){
QUnit.module('Canvas: drawMarkWithLabel');
QUnit.test('horizontal mark shows numeric zero with the caller transform preserved', function(assert) {
	const {canvas, invoke} = fixture();
	invoke('drawMarkWithLabel', {point: [1, 2], label: 0});
	assert.deepEqual(canvas.events, [['begin'], ['move', 20, 45], ['line', 20, 35], ['stroke'], ['close'], ['text', 0, 23, 55]]);
	assert.deepEqual(canvas.transform, [20, -20]);
	assert.equal(canvas.lineWidth, 0.04);
	assert.equal(canvas.stack.length, 0);
});


QUnit.test('vertical mark omits an empty label and restores state when text drawing throws', function(assert) {
	const {canvas, invoke} = fixture();
	invoke('drawMarkWithLabel', {point: [1, 2], type: 'vertical', label: ''});
	assert.deepEqual(canvas.events, [['begin'], ['move', 25, 40], ['line', 15, 40], ['stroke'], ['close']]);
	canvas.throwText = true;
	assert.throws(() => invoke('drawMarkWithLabel', {point: [1, 2], label: 'x'}), /font failed/);
	assert.deepEqual(canvas.transform, [20, -20]);
	assert.equal(canvas.stack.length, 0);
});


QUnit.test('mark rejects invalid scales and coordinates before changing transform', function(assert) {
	for (const options of [{scale: 0}, {scale: -1}, {scale: Infinity}, {point: [NaN, 0]}, {point: [0, Infinity]}]) {
		const {canvas, invoke} = fixture();
		assert.throws(() => invoke('drawMarkWithLabel', {point: [1, 2], ...options}), error => error.name === 'RangeError');
		assert.deepEqual(canvas.transform, [20, -20]);
		assert.deepEqual(canvas.events, []);
	}
});

};
