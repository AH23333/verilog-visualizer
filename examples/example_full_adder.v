module example_full_adder (
    input  a,
    input  b,
    input  cin,
    output sum,
    output cout
);
    wire s1, c1, c2;
    half_adder ha1 (a, b, s1, c1);
    half_adder ha2 (s1, cin, sum, c2);
    or  or1  (cout, c1, c2);
endmodule

module half_adder (
    input  a,
    input  b,
    output sum,
    output carry
);
    xor  xor1 (sum, a, b);
    and  and1 (carry, a, b);
endmodule
