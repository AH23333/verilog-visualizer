module example_counter4 (
    input clk,
    input reset,
    output reg [3:0] count = 4'b0000
);
    always @(posedge clk or posedge reset) begin
        if (reset)
            count <= 4'b0000;
        else
            count <= count + 1;
    end
endmodule
